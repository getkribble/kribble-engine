import { join } from 'node:path'
import { writeFileInFolders } from '../files.ts'
import { isFolderPage } from '../page/addresses.ts'
import { loadCodeLanguages } from '../page/code-colours.ts'
import { renderHtml } from '../page/html.ts'
import { type Page, parsePage } from '../page/page.ts'
import { getSiteFileAddress, getSitePageAddress } from './addresses.ts'
import { renderLanding } from './landing.ts'
import { getFolderPage, getSiteFileName, type SitePage, type SitePages } from './pages.ts'
import { getSiteBase, type SiteSettings } from './settings.ts'

/** Pages that redirect get no file. */
export async function writeSitePages(pages: SitePages, settings: SiteSettings, target: string) {
  for (const page of pages.values()) {
    if (page.redirectsTo !== undefined) continue
    await loadCodeLanguages(page.page)
    await writeFileInFolders(join(target, getSiteFileName(page, '.html')), renderSitePage(page, pages, settings))
  }
}

function renderSitePage(page: SitePage, pages: SitePages, settings: SiteSettings) {
  if (!page.isLanding) return renderText(page.page, page.path, pages, settings)
  const { text } = settings.landing!
  const renderedText = text && renderText(parsePage(text), page.path, pages, settings)
  return renderLanding(renderedText, pages, settings)
}

/** `pagePath` is the page that the links in the text are written for. */
function renderText(page: Page, pagePath: string, pages: SitePages, settings: SiteSettings) {
  const base = getSiteBase(settings)
  return renderHtml(page, {
    path: pagePath,
    hasHeadingLinks: true,
    getPageAddress: (escapedPath) => base + getLinkAddress(decodeURIComponent(escapedPath), pages),
    getFileAddress: (escapedPath) => base + getSiteFileAddress(decodeURIComponent(escapedPath)),
  })
}

/** `path` is a page, or a folder with a slash at its end. For a missing one, returns where it would be. */
function getLinkAddress(path: string, pages: SitePages) {
  const isFolder = path === '' || path.endsWith('/')
  if (isFolder) return getFolderPage(path.slice(0, -1), pages)?.address ?? getSitePageAddress(path + 'index.md', true)
  return pages.get(path)?.address ?? getSitePageAddress(path, isFolderPage(path, () => true))
}
