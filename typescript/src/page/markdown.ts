// The nodes of a page's markdown, created by markdown-parser/ and used for HTML, the editor, search and Word. Offsets
// count characters of the page's text.

export interface Range {
  from: number
  to: number
}

export type MarkdownNode =
  | Heading
  | Paragraph
  | Quote
  | List
  | Table
  | CodeBlock
  | HtmlBlock
  | Divider
  | Definition

export type InlineNode = Text | Character | LineBreak | Emphasis | InlineCode | Link | Image | InlineHtml | Checkbox

export type AnyNode = MarkdownNode | ListItem | TableCell | InlineNode

export interface Heading extends Range {
  type: 'heading'
  level: number
  children: InlineNode[]
  /** The # before the text with the space after it, or the line of = or - below it. */
  mark: Range
}

export interface Paragraph extends Range {
  type: 'paragraph'
  children: InlineNode[]
  /** Line breaks in the text that show as a space, from the end of a line's text to where the text continues. */
  lineWraps: Range[]
  /** True in a list without blank lines, which has no space around paragraphs. */
  isTight: boolean
}

export interface Quote extends Range {
  type: 'quote'
  /** Such as "note". Undefined for an ordinary quote. */
  callout?: string
  children: MarkdownNode[]
}

export interface List extends Range {
  type: 'list'
  isOrdered: boolean
  start: number
  items: ListItem[]
}

export interface ListItem extends Range {
  type: 'list-item'
  /** The - or the number. */
  mark: Range
  children: MarkdownNode[]
}

export type Alignment = '' | 'left' | 'center' | 'right'

export interface Table extends Range {
  type: 'table'
  alignments: Alignment[]
  /** Starts with the header. All rows have the same length. */
  rows: TableRow[]
}

export interface TableRow {
  from: number
  cells: TableCell[]
}

export interface TableCell extends Range {
  type: 'table-cell'
  children: InlineNode[]
}

export interface CodeBlock extends Range {
  type: 'code-block'
  /** False for indented code. */
  isFenced: boolean
  language: string
  /** The text after the language: a file name, or a kind of diagram. */
  name: string
  text: string
  /** In lists and quotes, they aren't contiguous on the page. */
  lines: CodeLine[]
}

/** A line of code. Its text and its range differ in length when it starts in the middle of a tab. */
export interface CodeLine extends Range {
  text: string
}

/** HTML is shown as text, and comments are hidden. */
export interface HtmlBlock extends Range {
  type: 'html-block'
  text: string
  isComment: boolean
}

export interface Divider extends Range {
  type: 'divider'
}

/** [name]: address, for links that only have the name. */
export interface Definition extends Range {
  type: 'definition'
  address: Address
}

/** The address of a link as written on the page. The range includes the <> around it. */
export interface Address extends Range {
  text: string
}

export interface Text extends Range {
  type: 'text'
  text: string
}

/** A character written as a code, such as &amp;, or with a backslash before it. */
export interface Character extends Range {
  type: 'character'
  text: string
  isEscaped: boolean
}

export interface LineBreak extends Range {
  type: 'line-break'
  /** False for a line break in the text that shows as a space. */
  isHard: boolean
}

export interface Emphasis extends Range {
  type: 'bold' | 'italic' | 'strike'
  markLength: number
  children: InlineNode[]
}

export interface InlineCode extends Range {
  type: 'code'
  markLength: number
  text: string
}

export interface Link extends Range {
  type: 'link'
  /** Starts with mailto: for a bare email address too. */
  address: string
  /** The address in the text. Undefined for [text][name], and for a bare address. */
  source?: Address
  children: InlineNode[]
  /** The brackets, with the address in them. */
  marks: Range[]
  /** True for a web or email address without link markup. */
  isBare: boolean
}

export interface Image extends Range {
  type: 'image'
  address: string
  source?: Address
  children: InlineNode[]
}

export interface InlineHtml extends Range {
  type: 'html'
  text: string
}

export interface Checkbox extends Range {
  type: 'checkbox'
  isChecked: boolean
}

export function getChildren(node: AnyNode): readonly AnyNode[] {
  if (node.type === 'list') return node.items
  if (node.type === 'table') return node.rows.flatMap((row) => row.cells)
  return 'children' in node ? node.children : []
}

/** In the order of the text, the node itself first. */
export function* walk(node: AnyNode): Generator<AnyNode> {
  yield node
  for (const child of getChildren(node)) yield* walk(child)
}

/** Includes the node itself when it is a heading. */
export function findHeadings(node: MarkdownNode): Heading[] {
  return [...walk(node)].filter((inner) => inner.type === 'heading')
}
