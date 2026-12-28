import { existsSync } from 'node:fs'
import { copyFile, cp, mkdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { findAddedBlocks } from '../blocks/added-blocks.ts'
import { type PageFolder, readPageFolder } from '../page-folder/page-folder.ts'
import { getSiteFilePath } from './addresses.ts'
import { getTextPaths, writeAgentFiles } from './agent-files.ts'
import { ADDED_BLOCKS_FOLDER, writeSiteContent } from './content.ts'
import { writeSitePages } from './html.ts'
import { buildLanguages } from './menus.ts'
import { readSitePages } from './pages.ts'
import { addRedirects } from './redirects.ts'
import { readSiteSettings, SETTINGS_FILE } from './settings.ts'
import { writeSitemap } from './sitemap.ts'
import { writeSocialCards } from './social-cards.ts'

/** Theme changes. The files are code that runs while the site is built. */
export const CUSTOM_FOLDER = '_site'

export interface SiteOptions {
  /** Includes the folder's own theme. Must be false for untrusted authors, because a theme is code. */
  hasCustomTheme: boolean
  addedBlocksFolder?: string
}

export async function prepareSite(source: string, target: string, { hasCustomTheme, addedBlocksFolder }: SiteOptions) {
  const folder = await readPageFolder(source, CUSTOM_FOLDER)
  const settings = await readSiteSettings(source)
  const pagesFolder = join(target, 'pages')
  const publicFolder = join(target, 'public')
  const themeFolder = join(target, 'custom')
  for (const old of [pagesFolder, publicFolder, themeFolder]) await rm(old, { recursive: true, force: true })

  const pages = readSitePages(folder, settings)
  addRedirects(pages, settings)
  const languages = buildLanguages(pages, settings)
  await writeSitePages(pages, settings, pagesFolder)
  const addedBlocks = addedBlocksFolder ? await findAddedBlocks(addedBlocksFolder) : []
  await writeSiteContent(target, { settings, languages, pages, addedBlocks })

  // Written last, because the folder's own files must not replace these.
  await copyFiles(folder, publicFolder)
  await writeAgentFiles(languages, getTextPaths(folder, pages), settings, publicFolder)
  await writeSocialCards(folder, pages, settings, publicFolder)
  await writeSitemap(languages, settings, publicFolder)
  if (addedBlocksFolder) await cp(addedBlocksFolder, join(publicFolder, ADDED_BLOCKS_FOLDER), { recursive: true })

  const customTheme = join(folder.root, CUSTOM_FOLDER)
  if (hasCustomTheme && existsSync(customTheme)) await cp(customTheme, themeFolder, { recursive: true })
}

async function copyFiles(folder: PageFolder, publicFolder: string) {
  for (const path of folder.files) {
    if (path === SETTINGS_FILE) continue
    const target = join(publicFolder, getSiteFilePath(path))
    await mkdir(dirname(target), { recursive: true })
    await copyFile(join(folder.root, path), target)
  }
}
