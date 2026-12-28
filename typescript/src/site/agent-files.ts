// Plain files of a site for agents:
//
//   - a .md file next to each page, with links that lead to the other .md files
//   - llms.txt: a list of them (https://llmstxt.org)
//   - llms-full.txt: all pages of a language in one file
//   - kribble-docs.json: the same list for programs, such as `kribble mcp docs`

import { join } from 'node:path'
import { writeFileInFolders } from '../files.ts'
import { relink } from '../page/links.ts'
import { getBody } from '../page/settings.ts'
import type { PageFolder } from '../page-folder/page-folder.ts'
import { getPathAddress, getSiteFilePath } from './addresses.ts'
import type { SiteLanguage } from './menus.ts'
import { getSiteFileName, hasText, type SitePage, type SitePages } from './pages.ts'
import type { SiteSettings } from './settings.ts'

const GENERATOR = 'kribble'
const LIST_FILE = 'llms.txt'
const ALL_PAGES_FILE = 'llms-full.txt'
export const MANIFEST_FILE = `${GENERATOR}-docs.json`
/** The line before each page in ALL_PAGES_FILE, with the path of the page's own file. */
export const PAGE_MARKER = new RegExp(`^<!-- ${GENERATOR}:page (\\S+) -->$`, 'm')

/** Installed programs read this list, so its names can't change. */
export interface DocsManifest {
  generator: string
  format: 1
  title: string
  description?: string
  variants: { prefix: string; lang?: string; llmsFull: string }[]
  pages: {
    title: string
    description?: string
    section?: string[]
    md: string
    url: string
    lang?: string
  }[]
}

/** Maps the paths of pages and all other files to their paths in the site. */
export function getTextPaths(folder: PageFolder, pages: SitePages) {
  const paths = new Map<string, string>()
  for (const page of pages.values()) paths.set(page.path, getSiteFileName(page, hasText(page) ? '.md' : '.html'))
  for (const file of folder.files) paths.set(file, getSiteFilePath(file))
  return paths
}

export async function writeAgentFiles(
  languages: SiteLanguage[],
  textPaths: Map<string, string>,
  settings: SiteSettings,
  publicFolder: string,
) {
  const { title, description } = settings
  const heading = `# ${title}\n` + (description ? `\n> ${toOneLine(description)}\n` : '')
  const files = new Map<string, string>()
  let list = heading + '\nEach page of this site is also there as markdown.\n'
  const manifest: DocsManifest = {
    generator: GENERATOR,
    format: 1,
    title,
    description: description || undefined,
    variants: [],
    pages: [],
  }

  for (const { folder, pages } of languages) {
    if (pages.length === 0) continue
    const prefix = folder && getPathAddress(folder) + '/'
    const lang = folder || undefined
    const allPagesPath = prefix + ALL_PAGES_FILE
    let allPages = heading
    list += `\n## ${folder ? settings.languages![folder] : 'Pages'}\n`
    list += `\nAll in one file: [${allPagesPath}](${allPagesPath})\n\n`

    for (const page of pages) {
      const { title, description } = page.info
      const textPath = textPaths.get(page.path)!
      files.set(textPath, getMarkdown(page, textPath, textPaths))
      allPages += `\n<!-- ${GENERATOR}:page ${textPath} -->\n${getMarkdown(page, allPagesPath, textPaths)}`
      list += `- [${title}](${textPath}): ${toOneLine(description)}\n`
      manifest.pages.push({
        title,
        description: description || undefined,
        section: page.trail.length > 0 ? page.trail : undefined,
        md: textPath,
        url: page.address,
        lang,
      })
    }
    files.set(allPagesPath, allPages)
    manifest.variants.push({ prefix, lang, llmsFull: allPagesPath })
  }
  files.set(LIST_FILE, list)
  files.set(MANIFEST_FILE, JSON.stringify(manifest, null, 2))
  for (const [path, text] of files) await writeFileInFolders(join(publicFolder, path), text)
}

/** The links are written for a file at `target`. */
function getMarkdown(page: SitePage, target: string, textPaths: Map<string, string>) {
  return getBody(relink(page.text, { from: page.path, to: target, newPaths: textPaths })).trim() + '\n'
}

function toOneLine(text: string) {
  return text.trim().replace(/\s+/g, ' ')
}
