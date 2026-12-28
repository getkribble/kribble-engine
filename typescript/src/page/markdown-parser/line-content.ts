// Finds where the content of a line in quotes and lists starts. In code, every space counts.

import { findLineStart } from '../text-lines.ts'

const TAB_WIDTH = 4
/** Up to four spaces after a marker belong to it. With more, the item starts with indented code. */
const MAX_SPACES_AFTER_MARKER = 4

/** What a line starts with in a quote or a list item. */
export type Container =
  | { type: 'quote' }
  | { type: 'list-item'; /** Of the marker with the spaces after it. */ width: number; firstLine: number }

/** A position in a line, possibly inside a tab: `spaces` is how many columns of the tab belong to the text after it. */
export class LinePosition {
  spaces = 0
  private column = 0

  constructor(
    private readonly source: string,
    readonly lineStart: number,
    public offset = lineStart,
  ) {}

  /** Skips the line starts of the containers, the outermost one first. */
  skipContainers(containers: Container[]) {
    for (const container of containers) {
      if (container.type === 'quote') this.skipQuoteMark()
      else if (container.firstLine === this.lineStart) this.skipMarker(container.width)
      else this.skipSpaces(container.width)
    }
    return this
  }

  /** Skips spaces and tabs up to `columns` wide. Returns the skipped width. */
  skipSpaces(columns = Infinity) {
    let skipped = 0
    while (skipped < columns && (this.spaces > 0 || /[ \t]/.test(this.source[this.offset] ?? ''))) {
      this.skipColumn()
      skipped++
    }
    return skipped
  }

  /** In columns, to an offset in the same line. */
  measureTo(offset: number) {
    const position = new LinePosition(this.source, this.lineStart, this.offset)
    position.column = this.column
    position.spaces = this.spaces
    let width = 0
    while (position.offset < offset || position.spaces > 0) {
      position.skipColumn()
      width++
    }
    return width
  }

  private skipQuoteMark() {
    this.skipSpaces(TAB_WIDTH - 1)
    if (this.source[this.offset] !== '>') return
    this.skipColumn()
    this.skipSpaces(1)
  }

  private skipMarker(width: number) {
    for (let i = 0; i < width && this.source[this.offset] !== '\n'; i++) this.skipColumn()
  }

  private skipColumn() {
    if (this.spaces > 0) {
      this.spaces--
    } else {
      const isTab = this.source[this.offset] === '\t'
      if (isTab) this.spaces = TAB_WIDTH - (this.column % TAB_WIDTH) - 1
      this.offset++
    }
    this.column++
  }
}

/** `outer` has the containers around the list. */
export function measureListItem(source: string, marker: { from: number; to: number }, outer: Container[]): Container {
  const firstLine = findLineStart(source, marker.from)
  const markerWidth = new LinePosition(source, firstLine).skipContainers(outer).measureTo(marker.to)

  const afterMarker = new LinePosition(source, firstLine).skipContainers([
    ...outer,
    { type: 'list-item', width: markerWidth, firstLine },
  ])
  const spaces = afterMarker.skipSpaces()
  const isEmpty = /[\r\n]/.test(source[afterMarker.offset] ?? '\n')
  const contentIndent = isEmpty || spaces > MAX_SPACES_AFTER_MARKER ? 1 : spaces
  return { type: 'list-item', width: markerWidth + contentIndent, firstLine }
}
