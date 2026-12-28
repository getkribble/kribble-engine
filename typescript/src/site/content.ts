// Generators depend on these names. docs/site-content.md explains them.

import { join } from 'node:path'
import type { AddedBlockFiles } from '../blocks/added-blocks.ts'
import { writeFileInFolders } from '../files.ts'
import type { PageHeading } from '../page/info.ts'
import { getPathAddress, getSiteFileAddress } from './addresses.ts'
import type { SiteLanguage, TopMenuItem } from './menus.ts'
import { getSiteFileName, isHomePage, type SitePage, type SitePages } from './pages.ts'
import { getSocialCardPath, hasSocialCard } from './social-cards.ts'
import { getSiteBase, getSiteOrigin, type SiteSettings } from './settings.ts'
import type { SidebarItem } from './sidebar.ts'

export interface SiteContent {
  title: string
  description: string
  /** Such as https://example.com, or empty. */
  origin: string
  /** After the origin, such as /docs/. */
  base: string

  logo?: string
  colour?: string
  background?: string
  darkBackground?: string
  headingFont?: string
  socialLinks?: string[]
  footer?: string

  addedBlocks?: ContentBlock[]

  /** The main one is the first. */
  languages: ContentLanguage[]
  pages: ContentPage[]
}

/** The addresses of the files that a page loads for an added block. */
export interface ContentBlock {
  styles?: string
  /** A module whose default export is a BlockBehaviour. */
  behaviour?: string
}

export interface ContentLanguage {
  /** '' for the main one. */
  folder: string
  /** Empty when the site has only one. */
  name: string
  top: TopMenuItem[]
  /** The side menus, by the start of the addresses of their pages. The longest match counts. */
  side: Record<string, SidebarItem[]>
}

/** A page of the site. Addresses that start with / don't include the site's base. */
export interface ContentPage {
  /** In the pages folder and in the finished site. */
  file: string
  title: string
  description: string
  /** Without the title. */
  headings?: PageHeading[]
  /** The titles of the folders around it. */
  trail?: string[]
  updated?: string
  /** Where its text is. */
  markdown?: string
  picture?: string
  isLanding?: boolean
  /** The page then has no file. */
  redirectsTo?: string
}

interface SiteParts {
  settings: SiteSettings
  languages: SiteLanguage[]
  pages: SitePages
  addedBlocks: AddedBlockFiles[]
}

export const ADDED_BLOCKS_FOLDER = '_blocks'

export async function writeSiteContent(target: string, { settings, languages, pages, addedBlocks }: SiteParts) {
  const { title, description, logo, colour, background, darkBackground, headingFont, socialLinks, footer } = settings
  const content: SiteContent = {
    title,
    description,
    origin: getSiteOrigin(settings),
    base: getSiteBase(settings),
    logo: logo ? '/' + getSiteFileAddress(logo) : undefined,
    colour: colour || undefined,
    background: background || undefined,
    darkBackground: darkBackground || undefined,
    headingFont: headingFont || undefined,
    socialLinks: omitEmpty(socialLinks),
    footer: footer || undefined,
    addedBlocks: omitEmpty(addedBlocks.map(describeBlock)),
    languages: languages.map(({ folder, top, side }) => ({
      folder: folder && getPathAddress(folder),
      name: settings.languages?.[folder] ?? '',
      top,
      side,
    })),
    pages: [...pages.values()].sort((a, b) => (a.path < b.path ? -1 : 1)).map((page) => describePage(page, settings)),
  }
  await writeFileInFolders(join(target, 'content.json'), JSON.stringify(content, null, 2))
}

function describeBlock({ styles, behaviour }: AddedBlockFiles): ContentBlock {
  const getAddress = (file: string | undefined) => file && `/${ADDED_BLOCKS_FOLDER}/${file}`
  return { styles: getAddress(styles), behaviour: getAddress(behaviour) }
}

function describePage(page: SitePage, settings: SiteSettings): ContentPage {
  const { info, redirectsTo, isLanding } = page
  const isAboutSite = isHomePage(page) && (isLanding || redirectsTo !== undefined)
  const { title, description } = isAboutSite ? settings : info
  const described: ContentPage = {
    file: getSiteFileName(page, '.html'),
    title,
    description,
    picture: hasSocialCard(page) ? '/' + getSocialCardPath(page) : undefined,
  }
  if (redirectsTo !== undefined) return { ...described, redirectsTo: '/' + redirectsTo }
  if (isLanding) return { ...described, isLanding }
  return {
    ...described,
    headings: omitEmpty(getHeadingsBelowTitle(info)),
    trail: omitEmpty(page.trail),
    updated: page.updated,
    markdown: '/' + getSiteFileName(page, '.md'),
  }
}

function getHeadingsBelowTitle({ title, headings }: SitePage['info']) {
  const [first] = headings
  return first?.level === 1 && first.text === title ? headings.slice(1) : headings
}

function omitEmpty<Item>(items: Item[] | undefined) {
  return items && items.length > 0 ? items : undefined
}
