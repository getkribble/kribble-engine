import type { BlockPrint, MarkdownBlockDefinition } from '../blocks/block.ts'
import { findFencedBlock, findMarkdownBlock, runBlock } from '../blocks/known-blocks.ts'
import { resolveLink } from './addresses.ts'
import { getCalloutTitle } from './callouts.ts'
import { drawBothThemes } from './drawings.ts'
import { HeadingIds } from './heading-ids.ts'
import { isTaskList, leadsOutOfSpace } from './html.ts'
import { getPageInfo } from './info.ts'
import type { Alignment, CodeBlock, Heading, Image, InlineNode, List, MarkdownNode, Quote, Table } from './markdown.ts'
import { type Block, getContent, type Page, type PageNode } from './page.ts'
import { capitalize, getPlainText } from './plain-text.ts'
import { getTitleHeading } from './titles.ts'

export interface PrintDocument {
  title: string
  /** Empty unless the settings have one. */
  description: string
  /** Settings that the page language doesn't know. */
  fields: Record<string, string>
  blocks: PrintBlock[]
}

/** `indent` is the number of lists and blocks around it. */
export type PrintBlock = { indent: number } & PrintContent

export type PrintContent =
  | { type: 'text'; runs: TextRun[] }
  /** Levels count from 1. */
  | { type: 'heading'; runs: TextRun[]; level: number; id: string }
  /** The title of a block, or of a part of one. */
  | { type: 'block-title'; runs: TextRun[]; id: string }
  /** The first line of an item. Levels count from 0. */
  | { type: 'list-item'; runs: TextRun[]; level: number; list: PrintList }
  | { type: 'code'; text: string; fileName: string }
  /** The first row is the header. */
  | { type: 'table'; rows: PrintCell[][] }
  | { type: 'picture'; picture: PrintPicture }
  /** A callout, or a quote with an empty one. */
  | { type: 'box'; callout: string; title: string; content: PrintBlock[] }
  | { type: 'divider' }

/** Shared by the items of one list. */
export interface PrintList {
  isOrdered: boolean
  start: number
  /** Each item starts with a checkbox instead of a bullet. */
  isTasks: boolean
}

export interface PrintCell {
  runs: TextRun[]
  alignment: Alignment
}

/** A file, with its path from the top of the space, or a drawing. */
export type PrintPicture = { path: string; description: string } | { svg: string; description: string }

/** Text with the same formatting throughout, or a line break or picture between such texts. */
export type TextRun = StyledText | 'line-break' | { picture: PrintPicture }

export interface TextStyle {
  isBold?: boolean
  isItalic?: boolean
  isStrike?: boolean
  isCode?: boolean
}

export interface StyledText extends TextStyle {
  text: string
  /** A website, or # and the id of a heading. */
  address?: string
}

const BIGGEST_LEVEL = 1
const SMALLEST_LEVEL = 6

export function toPrintDocument(page: Page, pagePath: string): PrintDocument {
  return {
    title: getPageInfo(page, pagePath).title,
    // Not the first text of the page, which the blocks already contain.
    description: page.settings.description,
    fields: page.settings.other,
    blocks: raiseHeadings(new PrintConverter(pagePath).convertPage(page)),
  }
}

/**
 * Makes the biggest headings level 1. Pages leave that level out, because it is their title, but in a document it is
 * for chapters.
 */
function raiseHeadings(blocks: PrintBlock[]) {
  const levels = blocks.map((block) => (block.type === 'heading' ? block.level : SMALLEST_LEVEL))
  const difference = Math.min(SMALLEST_LEVEL, ...levels) - BIGGEST_LEVEL
  return blocks.map((block) => (block.type === 'heading' ? { ...block, level: block.level - difference } : block))
}

class PrintConverter implements BlockPrint {
  private readonly ids = new HeadingIds()
  private blocks: PrintBlock[] = []
  private indent = 0
  private blockDepth = 0
  private listDepth = 0

  constructor(private readonly pagePath: string) {}

  convertPage(page: Page) {
    const title = getTitleHeading(page)
    if (title) this.ids.next(title) // so that a heading with the same text gets another id
    this.addNodes(title ? page.nodes.slice(1) : page.nodes)
    return this.blocks
  }

  add(content: PrintContent) {
    this.blocks.push({ ...content, indent: this.indent })
  }

  addNodes(nodes: PageNode[]) {
    for (const node of nodes) {
      if (node.type === 'block') this.addBlock(node)
      else if (node.type === 'stray-closing') this.add({ type: 'text', runs: [{ text: ':::' }] })
      else this.addMarkdown(node)
    }
  }

  private addBlock(block: Block) {
    const definition = findMarkdownBlock(block.name)
    this.blockDepth++
    if (definition) this.addKnownBlock(block, definition)
    else this.addNodes(block.children)
    this.blockDepth--
  }

  private addKnownBlock(block: Block, definition: MarkdownBlockDefinition) {
    const { title, children, parts } = block
    const { hasParts, hasTitle } = definition
    if (hasParts) this.addNodes(children)
    if (definition.toPrint && !(hasParts && parts.length === 0)) {
      const rest = hasParts ? { ...block, children: [] } : block
      runBlock(definition, () => definition.toPrint!(block, this), () => this.addNodes(getContent(rest)))
    } else if (hasParts) {
      parts.forEach(({ heading, children }) => this.addTitled(this.getRuns(heading.children), children, heading))
    } else if (hasTitle && title) {
      this.addTitled([{ text: title }], children)
    } else {
      this.addNodes(children)
    }
  }

  addTitled(runs: TextRun[], content: PageNode[], heading?: Heading) {
    this.add({ type: 'block-title', runs, id: heading ? this.ids.next(heading) : '' })
    this.addIndented(() => this.addNodes(content))
  }

  addIndented(addContent: () => void) {
    const { indent } = this
    this.indent++
    try {
      addContent()
    } finally {
      this.indent = indent
    }
  }

  addAddress(runs: TextRun[], address: string) {
    return withAddress(runs, address)
  }

  private addMarkdown(node: MarkdownNode) {
    switch (node.type) {
      case 'heading':
        return this.addHeading(node)
      case 'paragraph': {
        const only = node.children.length === 1 ? node.children[0] : undefined
        if (only?.type === 'image' && !node.isTight) return this.addPicture(only)
        return this.add({ type: 'text', runs: this.getRuns(node.children) })
      }
      case 'quote':
        return this.addBox(node)
      case 'list':
        return this.addList(node)
      case 'table':
        return this.addTable(node)
      case 'code-block':
        return this.addCode(node)
      case 'html-block':
        if (!node.isComment) this.add({ type: 'text', runs: [{ text: node.text }] })
        return
      case 'divider':
        return this.add({ type: 'divider' })
      case 'definition': // not shown
        return
    }
  }

  private addHeading(heading: Heading) {
    const runs = this.getRuns(heading.children)
    const id = this.ids.next(heading)
    const isOnItsOwn = this.blockDepth === 0 && this.indent === 0
    this.add(isOnItsOwn ? { type: 'heading', runs, level: heading.level, id } : { type: 'block-title', runs, id })
  }

  /** The box has its own list of blocks. */
  private addBox({ callout = '', children }: Quote) {
    const { blocks, indent } = this
    this.blocks = []
    this.indent = 0
    children.forEach((child) => this.addMarkdown(child))
    const content = this.blocks
    this.blocks = blocks
    this.indent = indent
    this.add({ type: 'box', callout, title: callout && getCalloutTitle(callout), content })
  }

  /** The first text goes beside the bullet, and the rest below. */
  private addList(node: List) {
    const list = { isOrdered: node.isOrdered, start: node.start, isTasks: isTaskList(node) }
    for (const { children } of node.items) {
      const first = children[0]?.type === 'paragraph' ? children[0] : undefined
      this.add({ type: 'list-item', runs: first ? this.getRuns(first.children) : [], level: this.listDepth, list })

      this.indent++
      this.listDepth++
      children.slice(first ? 1 : 0).forEach((child) => this.addMarkdown(child))
      this.listDepth--
      this.indent--
    }
  }

  private addCode(code: CodeBlock) {
    const definition = findFencedBlock(code.language)
    const addText = () => this.add({ type: 'code', text: code.text, fileName: code.name })
    if (definition?.kind === 'drawing') {
      const { svg } = drawBothThemes(definition, code).light
      this.add({ type: 'picture', picture: { svg, description: capitalize(definition.name) } })
    } else if (definition?.toPrint) {
      runBlock(definition, () => definition.toPrint!(code, this), addText)
    } else {
      addText()
    }
  }

  private addTable({ alignments, rows }: Table) {
    this.add({
      type: 'table',
      rows: rows.map(({ cells }) => {
        return cells.map((cell, column) => ({ runs: this.getRuns(cell.children), alignment: alignments[column] ?? '' }))
      }),
    })
  }

  addPicture(image: Image) {
    const picture = this.getLocalPicture(image)
    this.add(picture ? { type: 'picture', picture } : { type: 'text', runs: this.getRuns([image]) })
  }

  /** Undefined for images on websites, because making a document never fetches anything. */
  private getLocalPicture(image: Image): PrintPicture | undefined {
    const target = resolveLink(this.pagePath, image.address)
    return target && { path: target.path, description: getPlainText(image) }
  }

  /** `style` is the formatting of the parent nodes. */
  getRuns(nodes: InlineNode[], style: TextStyle = {}): TextRun[] {
    return nodes.flatMap((node): TextRun[] => {
      switch (node.type) {
        case 'text':
        case 'character':
          return [{ ...style, text: node.text }]
        case 'html':
          return node.text ? [{ ...style, text: node.text }] : []
        case 'line-break':
          return node.isHard ? ['line-break'] : [{ ...style, text: ' ' }]
        case 'code':
          return [{ ...style, text: node.text, isCode: true }]
        case 'bold':
          return this.getRuns(node.children, { ...style, isBold: true })
        case 'italic':
          return this.getRuns(node.children, { ...style, isItalic: true })
        case 'strike':
          return this.getRuns(node.children, { ...style, isStrike: true })
        case 'link':
          return withAddress(this.getRuns(node.children, style), node.address)
        case 'image': {
          const picture = this.getLocalPicture(node)
          return picture ? [{ picture }] : withAddress([{ ...style, text: getPlainText(node) }], node.address)
        }
        case 'checkbox':
          return [{ ...style, text: node.isChecked ? '☑' : '☐' }]
      }
    })
  }
}

/** Adds the address if it leads to a website or a heading. Other pages can't be opened from a document. */
function withAddress(runs: TextRun[], address: string): TextRun[] {
  if (!leadsOutOfSpace(address)) return runs
  return runs.map((run) => (typeof run === 'object' && 'text' in run ? { ...run, address } : run))
}
