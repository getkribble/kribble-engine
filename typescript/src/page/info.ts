import { getTitleFromPath, resolveLink } from './addresses.ts'
import { HeadingIds } from './heading-ids.ts'
import { findSourceLinks } from './links.ts'
import { findHeadings } from './markdown.ts'
import { getMarkdown, type Page } from './page.ts'
import { getPlainText } from './plain-text.ts'
import { LineNumbers } from './text-lines.ts'

export interface PageInfo {
  /** The first # heading, or the file name. */
  title: string
  /** From the settings, or else the first text. */
  description: string
  order: number | null
  /** Paths of pages and files in the space. */
  links: string[]
  headings: PageHeading[]
  /** All text, without markup. */
  text: string
  /** Settings that the page language doesn't know, such as a document number. */
  other?: Record<string, string>
}

export interface PageHeading {
  level: number
  text: string
  id: string
  /** The line in the page's text, counted from 1. */
  line: number
}

/** About what search engines show. */
const MAX_DESCRIPTION_LENGTH = 160

export function getPageInfo(page: Page, pagePath: string): PageInfo {
  const { description, order, other } = page.settings
  const headings = getTableOfContents(page)
  const title = headings.find((heading) => heading.level === 1 && heading.text !== '')?.text
  return {
    title: title ?? getTitleFromPath(pagePath),
    description: description || getFirstText(page),
    order,
    links: getLinkedPaths(page, pagePath),
    headings,
    text: getMarkdown(page).map(({ node }) => getPlainText(node)).join('\n').trim(),
    ...(Object.keys(other).length > 0 && { other }),
  }
}

/** Leaves out headings in blocks, lists and quotes. */
function getTableOfContents(page: Page) {
  const entries: PageHeading[] = []
  const ids = new HeadingIds()
  const lineNumbers = new LineNumbers(page.source)
  for (const { node, isInBlock } of getMarkdown(page)) {
    for (const heading of findHeadings(node)) {
      const id = ids.next(heading) // also for those that are left out, so that the others get the right number
      const isTopLevel = heading === node && !isInBlock
      if (!isTopLevel) continue
      entries.push({ level: heading.level, text: getPlainText(heading), id, line: lineNumbers.at(heading.from) })
    }
  }
  return entries
}

export function getHeadingIds(page: Page) {
  const ids = new HeadingIds()
  return new Set(getMarkdown(page).flatMap(({ node }) => findHeadings(node)).map((heading) => ids.next(heading)))
}

/** The start of the first text that isn't empty, on one line. */
function getFirstText(page: Page) {
  for (const { node, isInBlock } of getMarkdown(page)) {
    const text = node.type === 'paragraph' && !isInBlock ? shortenDescription(getPlainText(node)) : ''
    if (text) return text
  }
  return ''
}

/** Puts a text on one line and cuts it after a word. */
export function shortenDescription(text: string) {
  const line = text.replace(/\s+/g, ' ').trim()
  const characters = [...line]
  if (characters.length <= MAX_DESCRIPTION_LENGTH) return line
  const start = characters.slice(0, MAX_DESCRIPTION_LENGTH).join('')
  const lastSpace = start.lastIndexOf(' ')
  return (lastSpace > 0 ? start.slice(0, lastSpace) : start).replace(/[ ,.;:–-]+$/, '') + '…'
}

/** The linked pages and files, without duplicates. */
function getLinkedPaths(page: Page, pagePath: string) {
  const targets = findSourceLinks(page).map((link) => resolveLink(pagePath, link.text))
  const paths = targets.map((target) => (target?.isFolder ? undefined : target?.path))
  return [...new Set(paths.filter((path) => path !== undefined))].sort()
}
