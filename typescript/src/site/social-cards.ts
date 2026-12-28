import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { PageFolder } from '../page-folder/page-folder.ts'
import { loadSharp } from '../svg-to-png.ts'
import { getSiteFileName, isHomePage, type SitePage, type SitePages } from './pages.ts'
import { getSiteHost, type SiteSettings } from './settings.ts'
import { drawSocialCard, LOGO_SIZE, type SocialCard } from './social-card-svg.ts'

const FOLDER = '_previews'

export function getSocialCardPath(page: SitePage) {
  return `${FOLDER}/${getSiteFileName(page, '.png')}`
}

/** Pages that redirect have none, except the site's own address, which is shared the most. */
export function hasSocialCard(page: SitePage) {
  return page.redirectsTo === undefined || isHomePage(page)
}

export async function writeSocialCards(
  folder: PageFolder,
  pages: SitePages,
  settings: SiteSettings,
  publicFolder: string,
) {
  const sharp = await loadSharp()
  const logo = await readLogo(folder, settings)
  const shown = [...pages.values()].filter(hasSocialCard)
  await Promise.all(
    shown.map(async (page) => {
      const target = join(publicFolder, getSocialCardPath(page))
      await mkdir(dirname(target), { recursive: true })
      await sharp(Buffer.from(drawSocialCard(describePage(page, settings, logo)))).png().toFile(target)
    }),
  )
}

function describePage(page: SitePage, settings: SiteSettings, logo: string | undefined): SocialCard {
  const { title, description } = isHomePage(page) ? settings : page.info
  return {
    site: settings.title,
    logo,
    title,
    description,
    trail: page.trail.join(' / '),
    host: getSiteHost(settings),
    colour: settings.colour,
    background: settings.background,
    hasSerifTitle: settings.headingFont !== 'sans',
  }
}

/** Returns a data: address, or undefined when the logo is missing or isn't a picture. */
async function readLogo(folder: PageFolder, { logo }: SiteSettings) {
  if (!logo || !folder.files.has(logo)) return undefined
  const sharp = await loadSharp()
  try {
    const picture = sharp(join(folder.root, logo))
    const png = await picture.resize(LOGO_SIZE, LOGO_SIZE, { fit: 'contain', background: 'transparent' }).png().toBuffer()
    return `data:image/png;base64,${png.toString('base64')}`
  } catch {
    return undefined
  }
}
