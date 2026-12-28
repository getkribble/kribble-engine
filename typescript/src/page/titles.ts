import { getTitleFromPath } from './addresses.ts'
import { shortenDescription } from './info.ts'
import { findHeadings, type Heading, type Paragraph } from './markdown.ts'
import { getMarkdown, type Page, parsePage } from './page.ts'
import { getPlainText } from './plain-text.ts'
import { joinSettings, parseSetting, splitSettings } from './settings.ts'

/** The heading that the page starts with. */
export function getTitleHeading(page: Page): Heading | undefined {
  const first = page.nodes[0]
  return first?.type === 'heading' && first.level === 1 ? first : undefined
}

/** The text below the title, when it is short enough to be the page's description as a whole. */
export function getSubtitle(page: Page): Paragraph | undefined {
  const second = page.nodes[1]
  if (!getTitleHeading(page) || second?.type !== 'paragraph') return undefined
  const text = getPlainText(second).replace(/\s+/g, ' ')
  return text !== '' && shortenDescription(text) === text ? second : undefined
}

export function hasOnlyTitle(page: Page) {
  return page.nodes.length === 0 || (page.nodes.length === 1 && getTitleHeading(page) !== undefined)
}

/**
 * Adds a title to a page without one: the name or title in its settings, as other programs write it, or the file name.
 */
export function withTitle(text: string, pagePath: string) {
  if (hasTitle(parsePage(text))) return text

  let title = getTitleFromPath(pagePath)
  const { lines, body } = splitSettings(text)
  const otherLines = lines.filter((line) => {
    const { name, value } = parseSetting(line)
    const isTitle = value !== '' && (name === 'name' || name === 'title')
    if (isTitle) title = value
    return !isTitle
  })

  const content = `# ${title}\n\n${body.replace(/^[\r\n]+/, '')}`.replace(/[\r\n]+$/, '') + '\n'
  return otherLines.length > 0 ? joinSettings(otherLines, '\n' + content) : content
}

/** True for a # heading anywhere on the page. */
function hasTitle(page: Page) {
  return getMarkdown(page).some(({ node }) => findHeadings(node).some((heading) => heading.level === 1))
}
