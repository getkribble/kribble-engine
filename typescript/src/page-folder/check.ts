import { getHeadingIds } from '../page/info.ts'
import { checkLink, getLinks, type LinkablePages } from '../page/links.ts'
import { parsePage } from '../page/page.ts'
import { getProblems, type PageProblem } from '../page/problems.ts'
import { getSortedPagePaths, type PageFolder } from './page-folder.ts'

export interface FolderProblem extends PageProblem {
  /** The page with the problem. */
  path: string
}

/** Includes links that lead nowhere. */
export function checkPageFolder(folder: PageFolder): FolderProblem[] {
  const pages = getSortedPagePaths(folder).map((path) => ({ path, page: parsePage(folder.pages.get(path)!) }))
  const headingIds = new Map(pages.map(({ path, page }) => [path, getHeadingIds(page)]))
  const linkablePages: LinkablePages = {
    hasFolder: (path) => path === '' || hasPagesIn(path, folder),
    hasPageOrFile: (path) => folder.pages.has(path) || folder.files.has(path),
    getHeadingIds: (path) => headingIds.get(path),
  }
  return pages.flatMap(({ path, page }) => {
    const linkProblems = getLinks(page, path).flatMap((link) => {
      const message = checkLink(link, path, linkablePages)
      return message ? [{ line: link.line, message }] : []
    })
    return [...getProblems(page), ...linkProblems].map((problem) => ({ path, ...problem }))
  })
}

function hasPagesIn(folderPath: string, folder: PageFolder) {
  return [...folder.pages.keys()].some((path) => path.startsWith(folderPath + '/'))
}
