import type { BlockHtml, MarkdownBlockDefinition } from '../blocks/block.ts'
import { findFencedBlock, findMarkdownBlock, runBlock } from '../blocks/known-blocks.ts'
import { escapeHtml } from '../escape-html.ts'
import { escapePath, getEmbedAddress, hasScheme, isPagePath, isSafeAddress, isVideo, resolveLink } from './addresses.ts'
import { getCalloutTitle } from './callouts.ts'
import { renderCodeBlock } from './code-html.ts'
import { drawBothThemes } from './drawings.ts'
import { HeadingIds } from './heading-ids.ts'
import type {
  AnyNode,
  CodeBlock,
  Heading,
  Image,
  InlineNode,
  Link,
  List,
  MarkdownNode,
  Paragraph,
  Quote,
  Table,
} from './markdown.ts'
import { type Block, getContent, type Page, type PageNode } from './page.ts'
import { getPlainText } from './plain-text.ts'
import { LineNumbers } from './text-lines.ts'
import { getSubtitle, getTitleHeading } from './titles.ts'

export interface HtmlOptions {
  /** The path of the page in its space, for resolving links. */
  path?: string
  /** Turns an escaped path in the space into an address. By default, links to pages stay as they are written. */
  getPageAddress?: (path: string) => string
  getFileAddress?: (path: string) => string
  /** Adds a link to itself to each heading that site generators should list in the table of contents and the search. */
  hasHeadingLinks?: boolean
  /** Adds a data-line attribute with the source line to elements. Editors use it to find the text of an element. */
  hasLineMarks?: boolean
}

export function renderHtml(page: Page, options: HtmlOptions = {}) {
  return new HtmlWriter(page, options).write()
}

/** Checks only the first item. */
export function isTaskList(list: List) {
  const first = list.items[0]?.children[0]
  return first?.type === 'paragraph' && first.children[0]?.type === 'checkbox'
}

class HtmlWriter implements BlockHtml {
  private readonly ids = new HeadingIds()
  private readonly title: Heading | undefined
  private readonly subtitle: Paragraph | undefined
  private readonly lineNumbers: LineNumbers | undefined
  private blockDepth = 0

  constructor(
    private readonly page: Page,
    private readonly options: HtmlOptions,
  ) {
    this.title = getTitleHeading(page)
    this.subtitle = getSubtitle(page)
    if (options.hasLineMarks) this.lineNumbers = new LineNumbers(page.source)
  }

  write() {
    return this.writeNodes(this.page.nodes)
  }

  /** An attribute with the line of an offset, or '' without hasLineMarks. */
  lineMark(offset: number) {
    return this.lineNumbers ? ` data-line="${this.lineNumbers.at(offset)}"` : ''
  }

  writeNodes(nodes: PageNode[]): string {
    return nodes.map((node) => this.writeNode(node)).join('')
  }

  private writeNode(node: PageNode) {
    if (node.type === 'stray-closing') return `<p${this.lineMark(node.from)}>:::</p>`
    if (node.type !== 'block') return this.writeMarkdown(node)

    this.blockDepth++
    const definition = findMarkdownBlock(node.name)
    const html = definition ? this.writeBlock(node, definition) : this.writeNodes(node.children)
    this.blockDepth--
    return html
  }

  // ---- blocks ----

  private writeBlock(block: Block, definition: MarkdownBlockDefinition) {
    const writeBlock = () => definition.toHtml(block, this)
    if (!definition.hasParts) return runBlock(definition, writeBlock, () => this.writeNodes(block.children))

    const beforeParts = this.writeNodes(block.children)
    if (block.parts.length === 0) return beforeParts
    return beforeParts + runBlock(definition, writeBlock, () => this.writeNodes(getContent({ ...block, children: [] })))
  }

  createId(heading: Heading) {
    return this.ids.next(heading)
  }

  escape(text: string) {
    return escapeHtml(text)
  }

  // ---- markdown ----

  private writeMarkdown(node: MarkdownNode): string {
    switch (node.type) {
      case 'heading':
        return this.writeHeading(node)
      case 'paragraph':
        return this.writeParagraph(node)
      case 'quote':
        return this.writeQuote(node)
      case 'list':
        return this.writeList(node)
      case 'table':
        return this.writeTable(node)
      case 'code-block':
        return this.writeCodeBlock(node)
      case 'html-block':
        return node.isComment ? '' : `<p${this.lineMark(node.from)}>${escapeHtml(node.text)}</p>`
      case 'divider':
        return `<hr${this.lineMark(node.from)}>`
      case 'definition':
        return ''
    }
  }

  private writeHeading(heading: Heading) {
    const { hasHeadingLinks } = this.options
    const { level } = heading
    const id = this.ids.next(heading)
    const text = this.writeInlines(heading.children)
    if (!hasHeadingLinks) return `<h${level} id="${id}"${this.lineMark(heading.from)}>${text}</h${level}>`

    // Generators list every h1 to h6 in the table of contents. Headings in blocks don't belong there, so they are
    // headings by role only.
    if (this.blockDepth > 0) return `<div class="h${level}" role="heading" aria-level="${level}" id="${id}">${text}</div>`

    // A table of contents leaves out a heading without an id, so the id of the title is on the anchor inside it.
    const idAttribute = ` id="${id}"`
    const isTitle = heading === this.title
    const headingAttributes = isTitle ? '' : idAttribute + this.lineMark(heading.from)
    const anchorId = isTitle ? idAttribute : ''
    const anchor = `<a class="header-anchor"${anchorId} href="#${id}" aria-label="Link to this heading">&#8203;</a>`
    return `<h${level}${headingAttributes}>${text} ${anchor}</h${level}>`
  }

  private writeParagraph(paragraph: Paragraph) {
    const text = this.writeInlines(paragraph.children)
    if (paragraph.isTight) return text

    const mark = this.lineMark(paragraph.from)
    const only = paragraph.children.length === 1 ? paragraph.children[0] : undefined
    const embed = only?.type === 'link' ? this.writeEmbed(only, mark) : undefined
    return embed ?? `<p${paragraph === this.subtitle ? ' class="lead"' : ''}${mark}>${text}</p>`
  }

  /**
   * Writes a link that is alone in its paragraph as a player for a video or a file to download. Undefined for an
   * ordinary link.
   */
  private writeEmbed(link: Link, mark: string): string | undefined {
    const title = escapeText(link)
    const player = getEmbedAddress(link.address)
    if (player) {
      return `<iframe class="embed"${mark} src="${escapeHtml(player)}" title="${title}" loading="lazy" allowfullscreen></iframe>`
    }
    const address = this.escapeAddress(link.address)
    if (isVideo(link.address)) return `<video controls${mark} preload="metadata" src="${address}" title="${title}"></video>`
    const target = resolveLink(this.options.path ?? '', link.address)
    return target && !isPagePath(target.path) ? `<a class="file"${mark} download href="${address}">${title}</a>` : undefined
  }

  private writeQuote({ from, callout, children }: Quote) {
    const content = children.map((child) => this.writeMarkdown(child)).join('')
    if (!callout) return `<blockquote${this.lineMark(from)}>${content}</blockquote>`
    const title = `<p class="callout-title">${getCalloutTitle(callout)}</p>`
    return `<div class="callout ${callout}"${this.lineMark(from)}>${title}${content}</div>`
  }

  private writeList(list: List) {
    const tag = list.isOrdered ? 'ol' : 'ul'
    const start = list.isOrdered && list.start !== 1 ? ` start="${list.start}"` : ''
    const tasks = isTaskList(list) ? ' class="tasks"' : ''
    const items = list.items.map((item) => {
      const content = item.children.map((child) => this.writeMarkdown(child)).join('')
      return `<li${this.lineMark(item.from)}>${content}</li>`
    })
    return `<${tag}${this.lineMark(list.from)}${start}${tasks}>${items.join('')}</${tag}>`
  }

  private writeTable({ from, alignments, rows }: Table) {
    const lines = rows.map((row, rowIndex) => {
      const tag = rowIndex === 0 ? 'th' : 'td'
      const cells = row.cells.map(({ children }, column) => {
        const style = alignments[column] ? ` style="text-align:${alignments[column]}"` : ''
        return `<${tag}${style}>${this.writeInlines(children)}</${tag}>`
      })
      return `<tr${this.lineMark(row.from)}>${cells.join('')}</tr>`
    })
    return `<div class="table"${this.lineMark(from)}><table>${lines.join('')}</table></div>`
  }

  private writeCodeBlock(codeBlock: CodeBlock) {
    const definition = findFencedBlock(codeBlock.language)
    if (definition?.kind === 'text') {
      return runBlock(definition, () => definition.toHtml(codeBlock, this), () => this.writeCode(codeBlock))
    }
    if (definition?.kind === 'drawing') {
      // page-ui/page.css shows one of them.
      const { light, dark } = drawBothThemes(definition, codeBlock)
      const pictures = `<div class="on-light">${light.svg}</div><div class="on-dark">${dark.svg}</div>`
      return `<figure class="${definition.name}"${this.lineMark(codeBlock.from)}>${pictures}</figure>`
    }
    return this.writeCode(codeBlock)
  }

  /** Marks the line of the fence and the first line of code. */
  private writeCode(codeBlock: CodeBlock) {
    const { from, lines, isFenced } = codeBlock
    const codeMark = lines[0] && isFenced ? this.lineMark(lines[0].from) : ''
    return renderCodeBlock(codeBlock, { block: this.lineMark(from), code: codeMark })
  }

  // ---- inside a paragraph ----

  writeInlines(nodes: InlineNode[]) {
    return nodes.map((node) => this.writeInline(node)).join('')
  }

  private writeInline(node: InlineNode): string {
    switch (node.type) {
      case 'text':
      case 'character':
      case 'html':
        return escapeHtml(node.text)
      case 'line-break':
        return node.isHard ? '<br>' : '\n'
      case 'code':
        return `<code>${escapeHtml(node.text)}</code>`
      case 'bold':
        return `<strong>${this.writeInlines(node.children)}</strong>`
      case 'italic':
        return `<em>${this.writeInlines(node.children)}</em>`
      case 'strike':
        return `<del>${this.writeInlines(node.children)}</del>`
      case 'link': {
        const newTab = /^https?:/i.test(node.address) ? ' target="_blank" rel="noopener noreferrer"' : ''
        return `<a href="${this.escapeAddress(node.address)}"${newTab}>${this.writeInlines(node.children)}</a>`
      }
      case 'image':
        return this.writeImage(node)
      case 'checkbox':
        return `<input type="checkbox"${node.isChecked ? ' checked' : ''} disabled>`
    }
  }

  writeImage(image: Image) {
    return `<img src="${this.escapeAddress(image.address)}" alt="${escapeText(image)}" loading="lazy">`
  }

  escapeAddress(address: string) {
    return escapeHtml(this.getFinalAddress(address))
  }

  /** Resolves an address for where the page is shown. */
  private getFinalAddress(address: string) {
    const target = resolveLink(this.options.path ?? '', address)
    if (!target) return isSafeAddress(address) ? address : '#'

    const { path, isFolder, query, headingId } = target
    const getAddress = isFolder || isPagePath(path) ? this.options.getPageAddress : this.options.getFileAddress
    if (!getAddress) return address
    return getAddress(escapePath(isFolder && path ? path + '/' : path)) + query + (headingId && '#' + headingId)
  }
}

function escapeText(node: AnyNode) {
  return escapeHtml(getPlainText(node))
}

/** True for websites and for headings of the same page. */
export function leadsOutOfSpace(address: string) {
  return address.startsWith('#') || (hasScheme(address) && isSafeAddress(address))
}
