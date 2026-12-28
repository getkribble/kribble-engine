import { posix } from 'node:path'
import { getFileName, getFolder } from '../page/addresses.ts'
import { getLinks, relink } from '../page/links.ts'
import { parsePage } from '../page/page.ts'
import { withTitle } from '../page/titles.ts'
import {
  ASSETS_FOLDER,
  getSortedFilePaths,
  getSortedPagePaths,
  isIgnoredName,
  isInAssets,
  type PageFolder,
} from './page-folder.ts'

export interface PageSource {
  path: string
  text: string
}

export interface PreparedImport {
  pages: PageSource[]
  /** New paths by old paths. */
  files: Record<string, string>
}

const INDEX_PAGE = 'index.md'
/** Names of folder pages in other programs, in lowercase. */
const OTHER_INDEX_PAGES = ['readme.md', '_folder.md']

/**
 * Removes characters that some systems don't allow from names, makes README.md its folder's page, moves files to
 * _assets, and adds missing titles. Links are updated. Files without a link are left out.
 */
export function prepareImport(folder: PageFolder): PreparedImport {
  const newPaths = new NewPaths()

  const pagePaths = getSortedPagePaths(folder).filter((path) => !hasIgnoredName(path) && !isInAssets(path))
  const linkedPaths = new Set<string>()
  for (const path of pagePaths) {
    newPaths.assign(path, getImportedPagePath(path, folder))
    for (const link of getLinks(parsePage(folder.pages.get(path)!), path)) linkedPaths.add(link.path)
  }

  const files: Record<string, string> = {}
  for (const path of getSortedFilePaths(folder)) {
    if (hasIgnoredName(path) || (!linkedPaths.has(path) && !isInAssets(path))) continue
    const wanted = isInAssets(path) ? path : posix.join(getFolder(path), ASSETS_FOLDER, getFileName(path))
    files[path] = newPaths.assign(path, wanted)
  }

  const pages = pagePaths.map((oldPath) => {
    const path = newPaths.byOldPath.get(oldPath)!
    // README.md gets the name of its folder. For others, the old name may have characters that the new one lost.
    const titlePath = getFileName(path) === INDEX_PAGE ? path : oldPath
    const text = withTitle(folder.pages.get(oldPath)!, titlePath)
    return { path, text: relink(text, { from: oldPath, to: path, newPaths: newPaths.byOldPath }) }
  })
  return { pages, files }
}

/** The name isn't cleaned yet. */
function getImportedPagePath(path: string, folder: PageFolder) {
  const index = posix.join(getFolder(path), INDEX_PAGE)
  const isIndex = OTHER_INDEX_PAGES.includes(getFileName(path).toLowerCase()) && !folder.pages.has(index)
  return isIndex ? index : path
}

function hasIgnoredName(path: string) {
  return path.split('/').some(isIgnoredName)
}

class NewPaths {
  readonly byOldPath = new Map<string, string>()
  /** In lowercase: file names on Windows and macOS ignore case. */
  private readonly taken = new Set<string>()

  /** Adds a number when the wanted path is taken. */
  assign(oldPath: string, wanted: string) {
    const cleaned = cleanPath(wanted)
    const extension = posix.extname(cleaned)
    const withoutExtension = cleaned.slice(0, cleaned.length - extension.length)
    let path = cleaned
    for (let number = 2; this.taken.has(path.toLowerCase()); number++) {
      path = `${withoutExtension} ${number}${extension}`
    }
    this.taken.add(path.toLowerCase())
    this.byOldPath.set(oldPath, path)
    return path
  }
}

/** Removes what names in a space can't have. PagePath.cs on the server has the same rules, and refuses other names. */
function cleanPath(path: string) {
  const extension = posix.extname(path)
  const names = path.slice(0, path.length - extension.length).split('/')
  const cleaned = names.map((name) => cleanName(name) || 'Untitled').join('/')
  const cleanedExtension = cleanName(extension)
  return cleanedExtension ? `${cleaned}.${cleanedExtension}` : cleaned
}

function cleanName(name: string) {
  return name
    .replace(/[\p{Cc}\\:*?"<>|#%]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[ .]+|[ .]+$/g, '')
}
