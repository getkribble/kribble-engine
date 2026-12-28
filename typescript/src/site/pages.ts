import { findFolderPage, getFileName, getFolder, isFolderPage } from '../page/addresses.ts'
import { getPageInfo, type PageInfo } from '../page/info.ts'
import { type Page, parsePage } from '../page/page.ts'
import { getSortedPagePaths, type PageFolder } from '../page-folder/page-folder.ts'
import { getSitePageAddress, UniqueAddresses } from './addresses.ts'
import { expandIncludes } from './includes.ts'
import type { SiteSettings } from './settings.ts'

export interface SitePage {
  /** In the folder, such as Guides/First steps.md. */
  path: string
  /** Contains the included pages. */
  text: string
  page: Page
  info: PageInfo
  /** True for the index.md or README.md of its folder. */
  isFolderPage: boolean
  /** The address in the site, such as guides/first-steps, or guides/ for a folder's own page. */
  address: string
  /** The titles of the folders around it. */
  trail: string[]
  /** Such as 2026-10-14. */
  updated?: string
  /** The address that a page without text redirects to. */
  redirectsTo?: string
  /** For the page described in site.json. */
  isLanding?: boolean
}

/** By path. */
export type SitePages = Map<string, SitePage>

/** The path of the home page when there is none. */
const DEFAULT_HOME_PAGE = 'index.md'

export function readSitePages(folder: PageFolder, settings: SiteSettings): SitePages {
  const pages: SitePages = new Map()
  const addresses = new UniqueAddresses()
  for (const path of getSortedPagePaths(folder)) {
    const isPageOfFolder = isFolderPage(path, (other) => folder.pages.has(other))
    pages.set(path, {
      ...readSitePage(path, expandIncludes(folder.pages, path, folder.pages.get(path)!)),
      isFolderPage: isPageOfFolder,
      address: addresses.add(getSitePageAddress(path, isPageOfFolder)),
      updated: settings.dates?.[path],
    })
  }
  for (const page of pages.values()) page.trail = getTrail(page, pages, settings)
  if (settings.landing) {
    const page = createHomePage(pages)
    pages.set(page.path, { ...page, info: { ...page.info, title: settings.title }, isLanding: true })
  }
  return pages
}

/** An empty page for the site's own address, at the path of the existing home page. */
export function createHomePage(pages: SitePages): SitePage {
  return readSitePage(findHomePage(pages)?.path ?? DEFAULT_HOME_PAGE, '')
}

function readSitePage(path: string, text: string): SitePage {
  const page = parsePage(text)
  return { path, text, page, info: getPageInfo(page, path), isFolderPage: true, address: '', trail: [] }
}

/** The titles of the folders above a page, without the language folder. */
function getTrail(page: SitePage, pages: SitePages, settings: SiteSettings) {
  const trail: string[] = []
  let folder = getFolder(page.path)
  if (page.isFolderPage) folder = getFolder(folder)
  while (folder !== '' && folder !== getLanguage(page.path, settings)) {
    trail.unshift(getFolderTitle(folder, pages))
    folder = getFolder(folder)
  }
  return trail
}

/** The title of the folder's own page, or the folder's name. */
export function getFolderTitle(folder: string, pages: SitePages) {
  return getFolderPage(folder, pages)?.info.title ?? getFileName(folder)
}

export function getFolderPage(folder: string, pages: SitePages) {
  const path = findFolderPage(folder, (path) => pages.has(path))
  return path === undefined ? undefined : pages.get(path)
}

export function findHomePage(pages: SitePages) {
  return getFolderPage('', pages)
}

/** Returns '' for the main language. */
export function getLanguage(pagePath: string, { languages = {} }: SiteSettings) {
  const firstFolder = pagePath.includes('/') ? pagePath.slice(0, pagePath.indexOf('/')) : ''
  return Object.hasOwn(languages, firstFolder) ? firstFolder : ''
}

export function getPagesIn(folder: string, pages: SitePages): SitePages {
  const prefix = folder && folder + '/'
  return new Map([...pages].filter(([path]) => path.startsWith(prefix)))
}

export function isHomePage(page: SitePage) {
  return page.address === ''
}

/** False for the landing page and for pages that redirect. */
export function hasText(page: SitePage) {
  return !page.isLanding && page.redirectsTo === undefined
}

/** Such as guides/first-steps.md, or guides/index.md for a folder's own page. */
export function getSiteFileName({ address }: SitePage, extension: string) {
  return (address === '' || address.endsWith('/') ? address + 'index' : address) + extension
}
