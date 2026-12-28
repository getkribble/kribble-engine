// A definition is a plain object without runtime imports, so it can come from a plain JavaScript file.

import type { CodeBlock, Heading, Image, InlineNode } from '../page/markdown.ts'
import type { Block, PageNode } from '../page/page.ts'
import type { PrintContent, TextRun, TextStyle } from '../page/print.ts'
import type { Grammar } from './grammar.ts'

export type BlockDefinition = MarkdownBlockDefinition | TextBlockDefinition | DrawingDefinition

/** Markdown between :::name and :::, such as steps. */
export interface MarkdownBlockDefinition {
  kind: 'markdown'
  /** Lowercase letters, digits and dashes. */
  name: string
  /**
   * Splits the content at its headings into parts. toHtml and toPrint write only the parts: the content before the
   * first heading is already written, and without a heading they aren't called.
   */
  hasParts?: boolean
  hasTitle?: boolean
  /** The completion after the colons, with placeholders, such as "steps\n### ${1:First}\n$0\n:::". */
  snippet?: string
  check?(block: Block): string | undefined
  toHtml(block: Block, html: BlockHtml): string
  /** For Word documents. By default they get the content, with a title for each part. */
  toPrint?(block: Block, print: BlockPrint): void
}

/** Text in its own language between ```name and ```, written as HTML. */
export interface TextBlockDefinition extends FencedBlockDefinition {
  kind: 'text'
  toHtml(code: CodeBlock, html: BlockHtml): string
  /** For Word documents. By default they get the text as code. */
  toPrint?(code: CodeBlock, print: BlockPrint): void
}

/** Text between ```name and ``` that is drawn as a picture, such as a diagram. */
export interface DrawingDefinition extends FencedBlockDefinition {
  kind: 'drawing'
  /** Word documents use the light one. */
  draw(code: Code): Record<Theme, Picture>
}

interface FencedBlockDefinition {
  /** Lowercase letters, digits and dashes. */
  name: string
  grammar?: Grammar
  /** Line numbers start at 1. */
  check?(code: Code): BlockProblem[]
}

export interface Code {
  language: string
  /** The text after the language: a file name, or a kind of diagram. */
  name: string
  text: string
}

export interface BlockProblem {
  line: number
  message: string
}

export type Theme = 'light' | 'dark'

export interface Picture {
  svg: string
  width: number
  height: number
}

export interface BlockHtml {
  writeNodes(nodes: PageNode[]): string
  writeInlines(nodes: InlineNode[]): string
  writeImage(image: Image): string
  escape(text: string): string
  /** Resolves an address for where the page is shown, and escapes it. */
  escapeAddress(address: string): string
  /** The id for the element of a part, for links to its heading. Call it once per heading. */
  createId(heading: Heading): string
  /** An attribute with the source line of an element, for editors. Can be empty. */
  lineMark(offset: number): string
}

export interface BlockPrint {
  addNodes(nodes: PageNode[]): void
  add(content: PrintContent): void
  addPicture(image: Image): void
  /** Adds a title with indented content below it. Links to the heading lead to the title. */
  addTitled(title: TextRun[], content: PageNode[], heading?: Heading): void
  addIndented(addContent: () => void): void
  getRuns(nodes: InlineNode[], style?: TextStyle): TextRun[]
  /** Links the runs if the address can be opened from a document. */
  addAddress(runs: TextRun[], address: string): TextRun[]
}
