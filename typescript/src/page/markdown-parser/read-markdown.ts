// Converts the syntax tree of Lezer's parser to the nodes of ../markdown.ts.

import type { SyntaxNode, Tree } from '@lezer/common'
import { parser, Table as TableSyntax, TaskList } from '@lezer/markdown'
import { isCalloutKind, readCalloutMarker } from '../callouts.ts'
import { type BlockLine, blockLines, readBlockLine } from './block-lines.ts'
import { decodeEntity } from './entities.ts'
import { htmlBlocks } from './html-blocks.ts'
import { type Container, LinePosition, measureListItem } from './line-content.ts'
import { createLinkSyntax, type Definitions, normalizeLabel } from './link-syntax.ts'
import {
  type Address,
  type Alignment,
  type CodeBlock,
  type CodeLine,
  type Definition,
  type Emphasis,
  type Heading,
  type HtmlBlock,
  type Image,
  type InlineCode,
  type InlineNode,
  type Link,
  type List,
  type ListItem,
  type MarkdownNode,
  type Paragraph,
  type Quote,
  type Range,
  type Table,
  type TableCell,
  walk,
} from '../markdown.ts'
import { spacesInLines } from './spaces.ts'
import { strikethrough } from './strikethrough.ts'
import { readAlignment, splitCells } from '../tables.ts'
import { tablesAfterText } from './tables-after-text.ts'
import { findLineEnd, findLineStart, findNextLine } from '../text-lines.ts'

const baseParser = parser.configure([TableSyntax, tablesAfterText, TaskList, strikethrough, spacesInLines, htmlBlocks, blockLines])
const parserWithoutDefinitions = baseParser.configure(createLinkSyntax(new Map()))
const INDENTED_CODE_WIDTH = 4

export interface Markdown {
  nodes: (MarkdownNode | BlockLine)[]
  /** Each > that starts a line of a quote. */
  quoteMarks: Range[]
}

/** The settings of the page end at `bodyStart`. */
export function readMarkdown(source: string, bodyStart: number): Markdown {
  const parserText = getParserText(source, bodyStart)
  let tree = parserWithoutDefinitions.parse(parserText)
  const definitions = readDefinitions(tree, source)
  // They can be below the links that need them.
  if (definitions.size > 0) tree = baseParser.configure(createLinkSyntax(definitions)).parse(parserText)
  return new MarkdownReader(source, tree.topNode, definitions).read()
}

/**
 * The text for the parser, with unchanged offsets. The settings and carriage returns are blank. In |---|---| with
 * spaces after it, the last pipe moves behind them, because Lezer wouldn't see a table otherwise.
 */
function getParserText(source: string, bodyStart: number) {
  const settings = source.slice(0, bodyStart).replace(/[^\n]/g, ' ')
  const body = source.slice(bodyStart).replaceAll('\r', ' ')
  return settings + body.replace(/^([ \t>]*[|:-][ \t|:-]*)\|([ \t]+)$/gm, '$1$2|')
}

/** Of definitions with the same name, the first one counts. */
function readDefinitions(tree: Tree, source: string): Definitions {
  const definitions = new Map<string, string>()
  tree.iterate({
    enter({ name, node }) {
      const label = name === 'LinkReference' && node.getChild('LinkLabel')
      const address = node.getChild('URL')
      if (!label || !address) return
      const key = normalizeLabel(source.slice(label.from, label.to))
      if (!definitions.has(key)) definitions.set(key, decodeAddress(readAddress(source, address).text))
    },
  })
  return definitions
}

class MarkdownReader {
  private readonly quoteMarks = new Map<number, Range>()

  constructor(
    private readonly source: string,
    private readonly root: SyntaxNode,
    private readonly definitions: Definitions,
  ) {}

  read(): Markdown {
    this.root.cursor().iterate((node) => {
      if (node.name === 'QuoteMark') this.quoteMarks.set(node.from, { from: node.from, to: node.to })
    })
    return { nodes: this.readPage(), quoteMarks: [...this.quoteMarks.values()] }
  }

  // ---- blocks ----

  private readPage() {
    const nodes: Markdown['nodes'] = []
    for (const child of getNodes(this.root)) {
      const node = child.name === 'BlockLine' ? this.readBlockLine(child) : this.readBlock(child, false)
      if (node) nodes.push(node)
    }
    return nodes
  }

  private readBlockLine({ from }: SyntaxNode): BlockLine {
    const to = findLineEnd(this.source, from)
    return { type: 'block-line', from, to, ...readBlockLine(this.source.slice(from, to)) }
  }

  private readBlocks(parent: SyntaxNode, isTight = false) {
    const blocks: MarkdownNode[] = []
    for (const child of getNodes(parent)) {
      const block = this.readBlock(child, isTight)
      if (block) blocks.push(block)
    }
    return blocks
  }

  private readBlock(node: SyntaxNode, isTight: boolean): MarkdownNode | undefined {
    switch (node.name) {
      case 'Paragraph':
      case 'Task':
        return this.readParagraph(node, node.from, isTight)
      case 'Blockquote':
        return this.readQuote(node)
      case 'BulletList':
      case 'OrderedList':
        return this.readList(node)
      case 'Table':
        return this.readTable(node)
      case 'FencedCode':
        return this.readFencedCode(node)
      case 'CodeBlock':
        return this.readIndentedCode(node)
      case 'HTMLBlock':
      case 'CommentBlock':
        return this.readHtmlBlock(node)
      case 'HorizontalRule':
        return { type: 'divider', from: node.from, to: node.to }
      case 'LinkReference':
        return this.readDefinition(node)
    }
    const heading = /^(ATX|Setext)Heading(\d)$/.exec(node.name)
    return heading ? this.readHeading(node, Number(heading[2]), heading[1] === 'Setext') : undefined
  }

  private readHeading(node: SyntaxNode, level: number, isUnderlined: boolean): Heading {
    const marks = node.getChildren('HeaderMark')
    const [firstMark, closingMark] = marks as [SyntaxNode, SyntaxNode?]
    if (isUnderlined) {
      const textEnd = findLineStart(this.source, firstMark.from) - 1
      const children = this.readInlines(node, node.from, this.trimEnd(node.from, textEnd))
      return { type: 'heading', level, from: node.from, to: node.to, children, mark: toRange(firstMark) }
    }

    const textStart = Math.min(this.skipSpaces(firstMark.to), node.to)
    const textEnd = this.trimEnd(textStart, closingMark?.from ?? node.to)
    const children = this.readInlines(node, textStart, textEnd)
    return { type: 'heading', level, from: node.from, to: node.to, children, mark: { from: node.from, to: textStart } }
  }

  private readParagraph(node: SyntaxNode, from: number, isTight: boolean): Paragraph {
    const to = this.trimEnd(from, node.to)
    const children = this.readInlines(node, from, to)
    return { type: 'paragraph', from, to, children, lineWraps: this.findLineWraps(from, to, children), isTight }
  }

  private findLineWraps(from: number, to: number, children: InlineNode[]) {
    const hardBreaks = children
      .flatMap((child) => [...walk(child)])
      .filter((node) => node.type === 'line-break' && node.isHard)
    const lineWraps: Range[] = []
    for (let at = this.source.indexOf('\n', from); at >= 0 && at < to; at = this.source.indexOf('\n', at + 1)) {
      const isHard = hardBreaks.some((hardBreak) => hardBreak.from <= at && at < hardBreak.to)
      if (!isHard) lineWraps.push({ from: this.trimEnd(from, at), to: this.skipLineStart(at + 1) })
    }
    return lineWraps
  }

  private readQuote(node: SyntaxNode): Quote {
    const to = findLineEnd(this.source, this.trimEnd(node.from, node.to))
    const quote: Quote = { type: 'quote', from: node.from, to, children: this.readBlocks(node) }
    const paragraph = getNodes(node).find((child) => child.name !== 'QuoteMark')
    if (paragraph?.name !== 'Paragraph') return quote

    const markerEnd = findLineEnd(this.source, paragraph.from)
    const marker = readCalloutMarker(this.source.slice(paragraph.from, markerEnd))
    if (!marker || !isCalloutKind(marker.kind) || marker.textAfter) return quote

    quote.callout = marker.kind
    quote.children.shift()
    const isOnlyMarker = markerEnd >= this.trimEnd(paragraph.from, paragraph.to)
    if (!isOnlyMarker) {
      const textStart = this.skipLineStart(this.source.indexOf('\n', markerEnd) + 1)
      quote.children.unshift(this.readParagraph(paragraph, textStart, false))
    }
    return quote
  }

  private readList(node: SyntaxNode): List {
    const items = node.getChildren('ListItem')
    const isTight = !this.hasBlankLineBetween(items) && !items.some((item) => this.hasBlankLineBetween(getContent(item)))
    const firstMark = items[0]!.getChild('ListMark')!
    return {
      type: 'list',
      from: node.from,
      to: node.to,
      isOrdered: node.name === 'OrderedList',
      start: Number.parseInt(this.getText(firstMark)) || 0,
      items: items.map((item) => this.readListItem(item, isTight)),
    }
  }

  private readListItem(node: SyntaxNode, isTight: boolean): ListItem {
    const mark = toRange(node.getChild('ListMark')!)
    return { type: 'list-item', from: node.from, to: node.to, mark, children: this.readBlocks(node, isTight) }
  }

  private hasBlankLineBetween(nodes: SyntaxNode[]) {
    return nodes.some((node, index) => {
      const following = nodes[index + 1]
      return following !== undefined && /\n[ \t\r>]*\n/.test(this.source.slice(node.to, following.from))
    })
  }

  private readTable(node: SyntaxNode): Table {
    const [header, ...rows] = getNodes(node).filter((child) => child.name === 'TableHeader' || child.name === 'TableRow')
    const dashes = getNodes(node).find((child) => child.name === 'TableDelimiter')!
    const alignments = splitCells(this.source, dashes.from, dashes.to).map((cell) => readAlignment(this.getText(cell)))
    return {
      type: 'table',
      from: node.from,
      to: node.to,
      alignments,
      rows: [header!, ...rows].map((row) => ({ from: row.from, cells: this.readCells(row, alignments) })),
    }
  }

  /** Extra cells of a row are left out, and missing ones are empty. */
  private readCells(row: SyntaxNode, alignments: Alignment[]): TableCell[] {
    const ranges = splitCells(this.source, row.from, row.to)
    return alignments.map((_, index) => {
      const range = ranges[index] ?? { from: row.to, to: row.to }
      const cell = row.getChildren('TableCell').find((child) => child.from >= range.from && child.from < range.to)
      const children = cell ? this.readInlines(cell, cell.from, Math.min(cell.to, range.to)) : []
      return { type: 'table-cell', ...range, children }
    })
  }

  private readFencedCode(node: SyntaxNode): CodeBlock {
    const infoNode = node.getChild('CodeInfo')
    const info = infoNode ? this.getText(infoNode).trim() : ''
    const languageEnd = info.includes(' ') ? info.indexOf(' ') : info.length
    // Lezer puts the end of unclosed code at the end of the page, below the last line.
    const to = this.trimEnd(node.from, node.to)
    const [openingFence, closingFence] = node.getChildren('CodeMark')

    const containers = this.getContainers(node)
    const fenceIndent = this.getContentStart(node.from, containers).measureTo(node.from)
    const codeStart = findNextLine(this.source, openingFence!.to)
    const codeEnd = closingFence ? findLineStart(this.source, closingFence.from) - 1 : to
    const lines = this.readLines(codeStart, codeEnd, containers, fenceIndent)
    return {
      type: 'code-block',
      isFenced: true,
      language: info.slice(0, languageEnd).toLowerCase(),
      name: info.slice(languageEnd).trim(),
      from: node.from,
      to,
      text: joinCodeLines(lines),
      lines,
    }
  }

  private readIndentedCode(node: SyntaxNode): CodeBlock {
    const { from } = node
    const to = this.trimEnd(from, node.to)
    const lines = this.readLines(from, to, this.getContainers(node), INDENTED_CODE_WIDTH)
    return { type: 'code-block', isFenced: false, language: '', name: '', from, to, text: joinCodeLines(lines), lines }
  }

  /**
   * Returns the lines between two offsets, without the line starts of the containers and up to `indent` columns of
   * spaces.
   */
  private readLines(from: number, to: number, containers: Container[], indent: number) {
    const lines: CodeLine[] = []
    for (let offset = from; offset <= to; offset = findNextLine(this.source, offset)) {
      const start = this.getContentStart(offset, containers)
      start.skipSpaces(indent)
      const lineEnd = findLineEnd(this.source, start.offset)
      const text = ' '.repeat(start.spaces) + this.source.slice(start.offset, lineEnd)
      lines.push({ from: start.offset, to: lineEnd, text })
    }
    return lines
  }

  /** The start of the line, after the > of quotes and the spaces of lists. */
  private getContentStart(offset: number, containers: Container[]) {
    return new LinePosition(this.source, findLineStart(this.source, offset)).skipContainers(containers)
  }

  /** The quotes and list items around a node, the outermost one first. */
  private getContainers(node: SyntaxNode): Container[] {
    const { parent } = node
    if (!parent) return []
    const outer = this.getContainers(parent)
    if (parent.name === 'Blockquote') return [...outer, { type: 'quote' }]
    return parent.name === 'ListItem' ? [...outer, measureListItem(this.source, parent.getChild('ListMark')!, outer)] : outer
  }

  private readHtmlBlock(node: SyntaxNode): HtmlBlock {
    const { from, to } = node
    const lines = this.readLines(from, to, this.getContainers(node), 0)
    const isComment = node.name === 'CommentBlock'
    return { type: 'html-block', from, to, text: lines.map((line) => line.text).join('\n').trim(), isComment }
  }

  private readDefinition(node: SyntaxNode): Definition | undefined {
    const address = node.getChild('URL')
    const { from, to } = node
    return address ? { type: 'definition', from, to, address: readAddress(this.source, address) } : undefined
  }

  // ---- inside a paragraph ----

  /** Returns the nodes between two offsets. Everything that the parser doesn't mark is text. */
  private readInlines(parent: SyntaxNode, from: number, to: number): InlineNode[] {
    const inlines = new InlineList()
    let position = from
    for (const child of getNodes(parent)) {
      if (child.from < position || child.to > to) continue
      const nodes = this.readInline(child)
      if (!nodes) continue
      this.addText(inlines, position, child.from)
      for (const node of nodes) inlines.add(node)
      position = Math.max(child.to, nodes.at(-1)?.to ?? 0)
    }
    this.addText(inlines, position, to)
    return inlines.nodes
  }

  /** Undefined for plain text, such as brackets that aren't a link. */
  private readInline(node: SyntaxNode): InlineNode[] | undefined {
    const { from, to } = node
    switch (node.name) {
      case 'Emphasis':
        return [this.readEmphasis(node, 'italic')]
      case 'StrongEmphasis':
        return [this.readEmphasis(node, 'bold')]
      case 'Strikethrough':
        return [this.readEmphasis(node, 'strike')]
      case 'InlineCode':
        return [this.readInlineCode(node)]
      case 'Link':
        return [this.readLink(node)]
      case 'Image':
        return [this.readImage(node)]
      case 'URL':
        return [this.readBareAddress(node, node)]
      case 'Autolink':
        return [this.readBareAddress(node, node.getChild('URL')!)]
      case 'Escape':
        return [{ type: 'character', from, to, text: this.source.slice(from + 1, to), isEscaped: true }]
      case 'Entity': {
        const text = decodeEntity(this.source.slice(from, to))
        return text === undefined ? undefined : [{ type: 'character', from, to, text, isEscaped: false }]
      }
      case 'HardBreak':
        return [{ type: 'line-break', from, to: this.skipLineStart(to), isHard: true }]
      case 'HTMLTag':
      case 'ProcessingInstruction':
        return [{ type: 'html', from, to, text: this.getText(node) }]
      case 'Comment':
        return [{ type: 'html', from, to, text: '' }]
      case 'TaskMarker':
        return [{ type: 'checkbox', from, to, isChecked: this.getText(node) !== '[ ]' }]
    }
    return undefined
  }

  private readEmphasis(node: SyntaxNode, type: Emphasis['type']): Emphasis {
    const { from, to } = node
    const markLength = node.firstChild!.to - from
    return { type, from, to, markLength, children: this.readInlines(node, from + markLength, to - markLength) }
  }

  private readInlineCode(node: SyntaxNode): InlineCode {
    const { from, to } = node
    const markLength = node.firstChild!.to - from
    let text = this.readWrappedText(from + markLength, to - markLength)
    if (isInTable(node)) text = text.replaceAll('\\|', '|')
    // A space at both ends is only there for code that starts or ends with a `.
    const isPadded = /^[ \n].*[ \n]$/s.test(text) && text.trim() !== ''
    if (isPadded) text = text.slice(1, -1)
    return { type: 'code', from, to, markLength, text }
  }

  /** Text that can span lines, without the line starts of lists and quotes. */
  private readWrappedText(from: number, to: number) {
    let text = ''
    let start = from
    for (let lineEnd = this.findLineEnd(from, to); lineEnd >= 0; lineEnd = this.findLineEnd(start, to)) {
      text += this.source.slice(start, lineEnd + 1)
      start = Math.min(this.skipLineStart(lineEnd + 1), to)
    }
    return withoutCarriageReturns(text + this.source.slice(start, to))
  }

  private readLink(node: SyntaxNode): Link {
    const { from, to } = node
    const [opening, closing] = node.getChildren('LinkMark') as [SyntaxNode, SyntaxNode]
    const children = this.readInlines(node, opening.to, closing.from)
    const marks = [toRange(opening), { from: closing.from, to }]
    return { type: 'link', from, to, ...this.readTarget(node), children, marks, isBare: false }
  }

  private readImage(node: SyntaxNode): Image {
    const { from, to } = node
    const [opening, closing] = node.getChildren('LinkMark') as [SyntaxNode, SyntaxNode]
    const children = this.readInlines(node, opening.to, closing.from)
    return { type: 'image', from, to, ...this.readTarget(node), children }
  }

  private readTarget(node: SyntaxNode): { address: string; source?: Address } {
    const [opening, closing, bracket] = node.getChildren('LinkMark') as [SyntaxNode, SyntaxNode, SyntaxNode?]
    if (bracket) { // [text](address)
      const url = node.getChild('URL')
      const source = url ? readAddress(this.source, url) : { from: bracket.to, to: bracket.to, text: '' }
      return { address: decodeAddress(source.text), source }
    }
    const label = node.getChild('LinkLabel') // [text][name], and [name][] and [name]
    const hasName = label && label.to - label.from > '[]'.length
    const name = hasName ? this.source.slice(label.from, label.to) : this.source.slice(opening.to - 1, closing.to)
    return { address: this.definitions.get(normalizeLabel(name)) ?? '' }
  }

  /** A web or email address, with or without <>. */
  private readBareAddress({ from, to }: SyntaxNode, addressNode: SyntaxNode): Link {
    const text = this.getText(addressNode)
    const isEmail = !/^[a-z][a-z0-9+.-]*:/i.test(text) && text.includes('@') && !text.includes('/')
    const scheme = isEmail ? 'mailto:' : /^www\./i.test(text) ? 'http://' : ''
    const marks = addressNode.from === from ? [] : [{ from, to: from + 1 }, { from: to - 1, to }]
    const children: InlineNode[] = [{ type: 'text', from: addressNode.from, to: addressNode.to, text }]
    return { type: 'link', from, to, address: scheme + text, children, marks, isBare: true }
  }

  private addText(inlines: InlineList, from: number, to: number) {
    let start = from
    for (let lineEnd = this.findLineEnd(from, to); lineEnd >= 0; lineEnd = this.findLineEnd(start, to)) {
      const textEnd = this.trimEnd(start, lineEnd)
      inlines.addText(this.source, start, textEnd)
      start = this.skipLineStart(lineEnd + 1)
      inlines.add({ type: 'line-break', from: textEnd, to: start, isHard: false })
    }
    inlines.addText(this.source, start, to)
  }

  // ---- places in the text ----

  /** The end of the line at `from`, or -1 when it is the last one before `to`. */
  private findLineEnd(from: number, to: number) {
    const lineEnd = this.source.indexOf('\n', from)
    return lineEnd < to ? lineEnd : -1
  }

  private getText({ from, to }: Range) {
    return withoutCarriageReturns(this.source.slice(from, to))
  }

  /** Skips the start of a continued line in a list or a quote. */
  private skipLineStart(lineStart: number) {
    let offset = lineStart
    while (/[ \t]/.test(this.source[offset] ?? '') || this.quoteMarks.has(offset)) offset++
    return offset
  }

  private skipSpaces(offset: number) {
    while (/[ \t]/.test(this.source[offset] ?? '')) offset++
    return offset
  }

  private trimEnd(from: number, to: number) {
    while (to > from && /\s/.test(this.source[to - 1]!)) to--
    return to
  }
}

class InlineList {
  readonly nodes: InlineNode[] = []

  add(node: InlineNode) {
    if (node.type === 'text') {
      const last = this.nodes.at(-1)
      if (last?.type === 'text' && last.to === node.from) {
        last.text += node.text
        last.to = node.to
        return
      }
    }
    this.nodes.push(node)
  }

  addText(source: string, from: number, to: number) {
    if (to > from) this.add({ type: 'text', from, to, text: withoutCarriageReturns(source.slice(from, to)) })
  }
}

function getNodes(parent: SyntaxNode) {
  const nodes: SyntaxNode[] = []
  for (let child = parent.firstChild; child; child = child.nextSibling) nodes.push(child)
  return nodes
}

function getContent(item: SyntaxNode) {
  return getNodes(item).filter((node) => node.name !== 'ListMark' && node.name !== 'QuoteMark')
}

function toRange({ from, to }: Range): Range {
  return { from, to }
}

const ESCAPED_OR_ENTITY = /\\([!-/:-@[-`{-~])|&#?[0-9a-z]+;/gi

function decodeAddress(text: string) {
  return text.replace(ESCAPED_OR_ENTITY, (code, escaped?: string) => escaped ?? decodeEntity(code) ?? code)
}

/** In a table, a pipe in text is escaped, even in code. */
function isInTable(node: SyntaxNode) {
  for (let parent = node.parent; parent; parent = parent.parent) if (parent.name === 'TableCell') return true
  return false
}

function readAddress(source: string, { from, to }: Range): Address {
  const text = source.slice(from, to)
  return { from, to, text: /^<.*>$/s.test(text) ? text.slice(1, -1) : text }
}

function joinCodeLines(lines: CodeLine[]) {
  return lines.map((line) => line.text + '\n').join('')
}

function withoutCarriageReturns(text: string) {
  return text.replaceAll('\r', '')
}
