// Where pages and files are in a site. These addresses are shared, so the rules for them can't change.

import { lowerEachLetter } from '../lower-case.ts'
import { escapePath, getFileName, getFolder, getPageAddress } from '../page/addresses.ts'

/**
 * The address of a page, unless it is taken: guides/first-steps for Guides/First steps.md, and guides/ for the folder's
 * own page.
 */
export function getSitePageAddress(pagePath: string, isFolderPage: boolean) {
  const folder = getFolder(pagePath)
  if (isFolderPage) return folder && getPathAddress(folder) + '/'
  return getPathAddress(getPageAddress(pagePath))
}

/** guides/first-steps for Guides/First steps. */
export function getPathAddress(path: string) {
  return path.split('/').map(getNameAddress).join('/')
}

/** Keeps letters and digits, and puts dashes between them for other characters. */
function getNameAddress(name: string) {
  const address = lowerEachLetter(name)
    .replace(/[^\p{L}\p{Nd} _-]/gu, '')
    .replace(/[ _-]+/g, '-')
    .replace(/^-|-$/g, '')
  return address || 'page'
}

/** Gives every page a different address, such as C#.md next to C.md. */
export class UniqueAddresses {
  private readonly used = new Set<string>()

  /** Adds a number when the address is taken. */
  add(address: string) {
    const end = address.endsWith('/') ? '/' : ''
    const withoutEnd = address.slice(0, address.length - end.length)
    let unique = address
    for (let number = 2; this.used.has(unique); number++) unique = `${withoutEnd}-${number}${end}`
    this.used.add(unique)
    return unique
  }
}

/** The folder is in lowercase, as for pages, because some file systems ignore case. */
export function getSiteFilePath(filePath: string) {
  const folder = getFolder(filePath)
  return folder ? `${lowerEachLetter(folder)}/${getFileName(filePath)}` : filePath
}

/** Escaped for a link. */
export function getSiteFileAddress(filePath: string) {
  return escapePath(getSiteFilePath(filePath))
}
