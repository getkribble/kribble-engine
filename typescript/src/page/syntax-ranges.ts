import { findFencedBlock, findMarkdownBlock } from '../blocks/known-blocks.ts'
import type { Alignment, AnyNode, Heading, Paragraph, Range } from './markdown.ts'
import { getChildren } from './markdown.ts'
import type { Block, Page, PageNode } from './page.ts'
import { getPlainText } from './plain-text.ts'
import { findUnfinishedTable, getRows } from './tables.ts'
import { findLineEnd, findLineStart } from './text-lines.ts'

export type SyntaxKind =
  | 'settings'
  /** Markup such as the stars around bold words. Editors hide it, except at the cursor. */
  | 'markup'
  | 'heading'
  /** The heading of a block's part, such as a tab. */
  | 'part'
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'link'
  /** The visible text of a link. */
  | 'link-text'
  | 'image'
  | 'quote'
  | 'callout'
  /** The marker of a list item. */
  | 'item'
  /** A checkbox. */
  | 'task'
  | 'table'
  /** A cell of a table, with the pipe before it. */
  | 'cell'
  /** The pipe at the end of a table row. */
  | 'row-end'
  | 'divider'
  | 'code-block'
  /** A code block that isn't shown as code, such as a diagram. */
  | 'drawing'
  /** From a block's opening line to its closing one. */
  | 'block'
  | 'block-open'
  | 'block-close'
  /** A code such as &amp; or &#xA0;. */
  | 'character'
  /** The text of a paragraph, also in a list or a quote, with the spaces after it. */
  | 'paragraph'
  /** The break between two lines of a paragraph, with the start of the next line. It shows as a space. */
  | 'line-wrap'
  /** The spaces before a line of an item, when it has no marker. */
  | 'item-indent'

export interface SyntaxRange extends Range {
  kind: SyntaxKind
  /** The level of a heading, or how many lists an item is in. */
  level?: number
  /**
   * A callout's kind, a block's name, a code block's language, the address of a link or an image, "ordered" for an
   * item of a numbered list, "done" for a ticked checkbox, "header" or "dashes" in the first two lines of a
   * table, or what a character's code stands for.
   */
  name?: string
  /** A code block's file name, a block's title, or an image's description. */
  title?: string
  /** True for a table, a drawing or a block. Editors show its HTML instead of the text, except at the cursor. */
  drawn?: boolean
  /** Of a cell. */
  alignment?: Alignment
}

/** Sorted by start, outer ranges first. */
export function getSyntaxRanges(page: Page) {
  return new SyntaxCollector(page).collect()
}

class SyntaxCollector {
  private readonly ranges: SyntaxRange[] = []

  constructor(private readonly page: Page) {}

  collect() {
    const { source, bodyStart, nodes, quoteMarks } = this.page
    if (bodyStart > 0) this.add('settings', { from: 0, to: source.slice(0, bodyStart).replace(/[\r\n]+$/, '').length })
    nodes.forEach((node) => this.addPageNode(node))
    quoteMarks.forEach((mark) => this.addQuoteMark(mark))
    return this.ranges.sort((a, b) => a.from - b.from || b.to - a.to)
  }

  private add(kind: SyntaxKind, { from, to }: Range, { level, name, title, drawn, alignment }: Partial<SyntaxRange> = {}) {
    this.ranges.push({
      from,
      to,
      kind,
      ...(level && { level }),
      ...(name && { name }),
      ...(title && { title }),
      ...(drawn && { drawn }),
      ...(alignment && { alignment }),
    })
  }

  private addPageNode(node: PageNode) {
    if (node.type === 'block') this.addBlock(node)
    else if (node.type !== 'stray-closing') this.addNode(node, 0)
  }

  private addBlock(block: Block) {
    const { name, title, openingLine, closingLine, children, parts } = block
    this.add('block', block, { name, drawn: closingLine !== undefined && findMarkdownBlock(name) !== undefined })
    this.add('block-open', openingLine, { name, title })
    if (closingLine) this.add('block-close', closingLine)

    children.forEach((child) => this.addPageNode(child))
    for (const part of parts) {
      this.addHeading('part', part.heading)
      part.children.forEach((child) => this.addPageNode(child))
    }
  }

  /** The > of a quote, with the spaces around it. */
  private addQuoteMark(mark: Range) {
    const { source } = this.page
    const lineStart = findLineStart(source, mark.from)
    const isFirstInLine = source.slice(lineStart, mark.from).trim() === ''
    this.add('markup', {
      from: isFirstInLine ? lineStart : mark.from,
      to: source[mark.to] === ' ' ? mark.to + 1 : mark.to,
    })
  }

  private addNode(node: AnyNode, listDepth: number) {
    const { from, to } = node
    switch (node.type) {
      case 'heading':
        return this.addHeading('heading', node)
      case 'paragraph':
        this.addParagraph(node, listDepth)
        break
      case 'divider':
        this.add('divider', this.getLines(node))
        break
      case 'quote':
        this.add(node.callout ? 'callout' : 'quote', node, { name: node.callout })
        break
      case 'list':
        node.items.forEach((item) => {
          this.add('item', item.mark, { level: listDepth + 1, name: node.isOrdered ? 'ordered' : '' })
          item.children.forEach((child) => this.addNode(child, listDepth + 1))
        })
        return
      case 'table':
        this.add('table', this.getLines(node), { drawn: true })
        this.addCells(node, node.alignments)
        break
      case 'code-block':
        if (node.isFenced) {
          const drawn = findFencedBlock(node.language) !== undefined
          this.add(drawn ? 'drawing' : 'code-block', this.getLines(node), { name: node.language, title: node.name, drawn })
        }
        break
      case 'bold':
      case 'italic':
      case 'strike':
      case 'code':
        this.add(node.type, node)
        this.add('markup', { from, to: from + node.markLength })
        this.add('markup', { from: to - node.markLength, to })
        break
      case 'link':
        this.add('link', node, { name: node.address })
        this.add('link-text', { from: node.marks[0]?.to ?? from, to: node.marks[1]?.from ?? to })
        node.marks.forEach((mark) => this.add('markup', mark))
        break
      case 'image':
        this.add('image', node, { name: node.address, title: getPlainText(node) })
        return
      case 'character':
        if (node.isEscaped) this.add('markup', { from, to: from + 1 })
        else this.add('character', node, { name: node.text })
        break
      case 'line-break':
        if (this.page.source[from] === '\\') this.add('markup', { from, to: from + 1 })
        if (node.isHard && listDepth > 0) this.addItemIndent(to, listDepth)
        break
      case 'checkbox':
        this.add('task', node, { name: node.isChecked ? 'done' : '' })
        break
    }
    getChildren(node).forEach((child) => this.addNode(child, listDepth))
  }

  private addHeading(kind: 'heading' | 'part', heading: Heading) {
    const isUnderlined = heading.mark.from > heading.from
    const lines = isUnderlined ? { from: heading.from, to: findLineStart(this.page.source, heading.mark.from) - 1 } : heading
    this.add(kind, this.getLines(lines), { level: heading.level })
    this.add('markup', heading.mark)
    heading.children.forEach((child) => this.addNode(child, 0))
  }

  private addParagraph(paragraph: Paragraph, listDepth: number) {
    const { source } = this.page
    const { from, to, lineWraps } = paragraph
    const table = findUnfinishedTable(source, paragraph)
    if (table) {
      this.add('table', this.getLines(table))
      this.addCells(table, [])
      return
    }

    // The first line of an unfinished table. The text after it belongs on a separate line.
    const isTableRow = source[from] === '|'
    if (isTableRow) return
    // With the spaces at the end, where the cursor can be.
    this.add('paragraph', { from, to: findLineEnd(source, to) })
    lineWraps.forEach((wrap) => this.add('line-wrap', wrap))
    if (listDepth > 0) this.addItemIndent(from, listDepth)
  }

  private addItemIndent(textStart: number, listDepth: number) {
    const { source } = this.page
    const lineStart = findLineStart(source, textStart)
    const isIndented = lineStart < textStart && source.slice(lineStart, textStart).trim() === ''
    if (isIndented) this.add('item-indent', { from: lineStart, to: textStart }, { level: listDepth })
  }

  private addCells(table: Range, alignments: Alignment[]) {
    const { source } = this.page
    for (const [rowIndex, cells] of getRows(source, table).entries()) {
      const name = ['header', 'dashes'][rowIndex]
      let from = findLineStart(source, cells[0]?.from ?? table.from)
      for (const [column, { to }] of cells.entries()) {
        this.add('cell', { from, to }, { name, alignment: alignments[column] })
        from = to
      }
      const lineEnd = findLineEnd(source, from)
      if (from < lineEnd) this.add('row-end', { from, to: lineEnd }, { name })
    }
  }

  /** Extends a range to whole lines. */
  private getLines({ from, to }: Range): Range {
    const { source } = this.page
    return { from: findLineStart(source, from), to: findLineEnd(source, Math.max(to - 1, from)) }
  }
}
