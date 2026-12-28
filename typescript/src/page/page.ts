import { findMarkdownBlock } from '../blocks/known-blocks.ts'
import type { Heading, MarkdownNode, Range } from './markdown.ts'
import type { BlockLine } from './markdown-parser/block-lines.ts'
import { readMarkdown } from './markdown-parser/read-markdown.ts'
import { parseSettings, type Settings } from './settings.ts'

export interface Page {
  source: string
  settings: Settings
  /** Where the text after the settings starts. */
  bodyStart: number
  nodes: PageNode[]
  /** Unclosed blocks, the outermost one first. */
  unclosedBlocks: Block[]
  /** The ::: that close nothing. */
  strayClosings: BlockLine[]
  /** Each > that starts a line of a quote. */
  quoteMarks: Range[]
}

export type PageNode = MarkdownNode | Block | StrayClosing

/** From the opening line to the closing one. */
export interface Block extends Range {
  type: 'block'
  /** Such as "steps". It can be an unknown name. */
  name: string
  title: string
  openingLine: Range
  /** Undefined for an unclosed block. */
  closingLine?: Range
  /** In a block with parts, only the content before the first heading. */
  children: PageNode[]
  /** Such as tabs or steps. */
  parts: BlockPart[]
}

/** A heading and its content, such as a tab. */
export interface BlockPart {
  heading: Heading
  children: PageNode[]
}

/** A ::: without an open block, which shows as text. */
export interface StrayClosing extends Range {
  type: 'stray-closing'
}

/** Never throws. getProblems lists what is wrong in a page. */
export function parsePage(source: string): Page {
  const { settings, bodyStart } = parseSettings(source)
  const { nodes, quoteMarks } = readMarkdown(source, bodyStart)
  const tree = new PageTreeBuilder(source.length).build(nodes)
  return { source, settings, bodyStart, quoteMarks, ...tree }
}

class PageTreeBuilder {
  private readonly nodes: PageNode[] = []
  private readonly strayClosings: BlockLine[] = []
  /** The innermost one is last. */
  private readonly openBlocks: Block[] = []

  constructor(private readonly sourceLength: number) {}

  build(markdown: (MarkdownNode | BlockLine)[]) {
    for (const node of markdown) {
      if (node.type !== 'block-line') this.add(node)
      else if (node.name) this.openBlock(node)
      else this.closeBlock(node)
    }
    return { nodes: this.nodes, unclosedBlocks: this.openBlocks, strayClosings: this.strayClosings }
  }

  private openBlock({ from, to, name, title }: BlockLine) {
    const openingLine = { from, to }
    const block: Block = { type: 'block', from, to: this.sourceLength, name, title, openingLine, children: [], parts: [] }
    this.add(block)
    this.openBlocks.push(block)
  }

  private closeBlock(line: BlockLine) {
    const block = this.openBlocks.pop()
    if (block) {
      block.closingLine = { from: line.from, to: line.to }
      block.to = line.to
    } else {
      this.strayClosings.push(line)
      this.add({ type: 'stray-closing', from: line.from, to: line.to })
    }
  }

  private add(node: PageNode) {
    const block = this.openBlocks.at(-1)
    if (!block) this.nodes.push(node)
    else if (findMarkdownBlock(block.name)?.hasParts) addToParts(block, node)
    else block.children.push(node)
  }
}

/** The first heading in a block sets the level that starts a part. Smaller ones are content. */
function addToParts(block: Block, node: PageNode) {
  const firstHeading = block.parts[0]?.heading
  if (node.type === 'heading' && node.level <= (firstHeading?.level ?? node.level)) {
    block.parts.push({ heading: node, children: [] })
    return
  }
  const siblings = block.parts.at(-1)?.children ?? block.children
  siblings.push(node)
}

/** The content of a block and its parts, in the order of the text. */
export function getContent({ children, parts }: Block): PageNode[] {
  return [...children, ...parts.flatMap((part) => [part.heading, ...part.children])]
}

/** Markdown that isn't nested in other markdown. */
export interface TopLevelMarkdown {
  node: MarkdownNode
  isInBlock: boolean
}

/** All markdown of a page in text order, also that in blocks. */
export function getMarkdown(page: Page): TopLevelMarkdown[] {
  return [...walkMarkdown(page.nodes, false)]
}

function* walkMarkdown(nodes: PageNode[], isInBlock: boolean): Generator<TopLevelMarkdown> {
  for (const node of nodes) {
    if (node.type === 'block') {
      yield* walkMarkdown(node.children, true)
      for (const part of node.parts) {
        yield { node: part.heading, isInBlock: true }
        yield* walkMarkdown(part.children, true)
      }
    } else if (node.type !== 'stray-closing') {
      yield { node, isInBlock }
    }
  }
}
