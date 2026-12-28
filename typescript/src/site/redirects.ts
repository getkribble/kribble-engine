import { getFolder } from '../page/addresses.ts'
import { hasOnlyTitle } from '../page/titles.ts'
import { createHomePage, findHomePage, getLanguage, getPagesIn, type SitePages } from './pages.ts'
import type { SiteSettings } from './settings.ts'
import { getFirstPageAddress } from './sidebar.ts'

/** Redirects the address of a folder without its own page to the first page in it, also for the site itself. */
export function addRedirects(pages: SitePages, settings: SiteSettings) {
  const homePage = findHomePage(pages) ?? createHomePage(pages)
  const wasMissing = !pages.has(homePage.path)
  pages.set(homePage.path, homePage)
  for (const page of pages.values()) {
    if (!page.isFolderPage || page.isLanding || !hasOnlyTitle(page.page)) continue
    const folder = getFolder(page.path)
    const isSameLanguage = (path: string) => getLanguage(path, settings) === getLanguage(page.path, settings)
    const others = [...getPagesIn(folder, pages)].filter(([path]) => path !== page.path && isSameLanguage(path))
    page.redirectsTo = getFirstPageAddress(new Map(others), folder)
  }
  const isUseless = wasMissing && homePage.redirectsTo === undefined // no page in the main language
  if (isUseless) pages.delete(homePage.path)
}
