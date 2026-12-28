import { join } from 'node:path'
import { escapeHtml } from '../escape-html.ts'
import { writeFileInFolders } from '../files.ts'
import type { SiteLanguage } from './menus.ts'
import { getSiteBase, getSiteOrigin, type SiteSettings } from './settings.ts'

/** Writes sitemap.xml, and a robots.txt that refers to it. Both need the whole address of the site. */
export async function writeSitemap(languages: SiteLanguage[], settings: SiteSettings, publicFolder: string) {
  const origin = getSiteOrigin(settings)
  if (!origin) return
  const siteAddress = origin + getSiteBase(settings)

  const landing = settings.landing ? [{ address: '', updated: undefined }] : []
  const pages = [...landing, ...languages.flatMap((language) => language.pages)]
  const entries = pages.map(({ address, updated }) => {
    const lastChange = updated ? `    <lastmod>${escapeHtml(updated)}</lastmod>\n` : ''
    return `  <url>\n    <loc>${escapeHtml(siteAddress + address)}</loc>\n${lastChange}  </url>\n`
  })
  const sitemap =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('')}</urlset>\n`
  await writeFileInFolders(join(publicFolder, 'sitemap.xml'), sitemap)

  const robots = `User-agent: *\nAllow: /\nSitemap: ${siteAddress}sitemap.xml\n`
  await writeFileInFolders(join(publicFolder, 'robots.txt'), robots)
}
