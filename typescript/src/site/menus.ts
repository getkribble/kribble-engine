import { posix } from 'node:path'
import { getPathAddress } from './addresses.ts'
import { getFolderPage, getFolderTitle, getLanguage, getPagesIn, hasText, type SitePage, type SitePages } from './pages.ts'
import type { NavItem, SiteSettings } from './settings.ts'
import { buildSidebar, getSidebarLinks, type SidebarItem } from './sidebar.ts'

export interface SiteLanguage {
  /** '' for the main one. */
  folder: string
  top: TopMenuItem[]
  /** The side menus, by the address of the folder whose pages show them. */
  side: Record<string, SidebarItem[]>
  /** The pages with text, in reading order. */
  pages: SitePage[]
}

export interface TopMenuItem {
  text: string
  link: string
  /** The start of the addresses of pages for which the item is marked. Undefined for external links. */
  section?: string
}

/** The main language is the first. */
export function buildLanguages(pages: SitePages, settings: SiteSettings): SiteLanguage[] {
  const folders = new Set(['', ...Object.keys(settings.languages ?? {}).sort()])
  return [...folders].map((folder) => {
    const isInLanguage = ([path]: [string, SitePage]) => getLanguage(path, settings) === folder
    return buildLanguage(folder, new Map([...pages].filter(isInLanguage)), settings.nav ?? [])
  })
}

/** Folders that the language lacks, such as untranslated ones, are left out. */
function buildLanguage(folder: string, pages: SitePages, nav: NavItem[]): SiteLanguage {
  const top: TopMenuItem[] = []
  const side: Record<string, SidebarItem[]> = {}
  const pagesOutsideSections = new Map(pages)
  const sectionLinks: string[] = []
  for (const item of nav) {
    if (!item.folder) {
      top.push({ text: item.text ?? '', link: item.link ?? '' })
      continue
    }
    const sectionFolder = posix.join(folder, item.folder)
    const sectionPages = getPagesIn(sectionFolder, pages)
    if (sectionPages.size === 0) continue
    for (const path of sectionPages.keys()) pagesOutsideSections.delete(path)

    const sidebar = buildSidebar(sectionPages, sectionFolder)
    const links = getSidebarLinks(sidebar)
    const section = `/${getPathAddress(sectionFolder)}/`
    const title = getFolderTitle(sectionFolder, sectionPages)
    top.push({ text: item.text || title, link: links[0] ?? '', section })
    side[section] = sidebar
    sectionLinks.push(...links)
  }

  const sidebar = buildSidebar(pagesOutsideSections, folder)
  const hasSections = Object.keys(side).length > 0
  if (!hasSections || !hasNothingButHomePage(pagesOutsideSections, folder)) side['/'] = sidebar
  return { folder, top, side, pages: findPages([...getSidebarLinks(sidebar), ...sectionLinks], pages) }
}

function hasNothingButHomePage(pages: SitePages, language: string) {
  return pages.size === 0 || (pages.size === 1 && getFolderPage(language, pages) !== undefined)
}

/** The linked pages, without duplicates and pages without text. */
function findPages(links: string[], pages: SitePages) {
  const pagesByLink = new Map(Array.from(pages.values(), (page) => ['/' + page.address, page]))
  return [...new Set(links)].map((link) => pagesByLink.get(link)!).filter(hasText)
}
