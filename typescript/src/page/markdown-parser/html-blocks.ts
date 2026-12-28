// HTML outside paragraphs. Lezer's own rule doesn't see empty lines in a quote, where HTML ends, and takes everything
// after them for HTML.

import type { BlockContext, Element, Line, MarkdownConfig } from '@lezer/markdown'
import { isBlockLine } from './block-lines.ts'

const TAGS =
  'address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|' +
  'fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|' +
  'menuitem|nav|noframes|ol|optgroup|option|p|param|section|source|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul'
const ATTRIBUTES = /(?:\s+[a-z:_][\w-.]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^']*'|"[^"]*"))?)*/.source
const EMPTY_LINE = /^\s*$/

/** The start of each kind of HTML, and what its last line contains. An empty line isn't part of it. */
const KINDS = [
  { start: /^<(?:script|pre|style|textarea)(?:\s|>|$)/i, end: /<\/(?:script|pre|style|textarea)>/i },
  { start: /^<!--/, end: /-->/, isComment: true },
  { start: /^<\?/, end: /\?>/ },
  { start: /^<![a-z]/i, end: />/ },
  { start: /^<!\[CDATA\[/, end: /\]\]>/ },
  { start: new RegExp(`^</?(?:${TAGS})(?:\\s|/?>|$)`, 'i'), end: EMPTY_LINE },
  { start: new RegExp(`^(?:</[a-z][\\w-]*\\s*>|<[a-z][\\w-]*${ATTRIBUTES}\\s*/?>)\\s*$`, 'i'), end: EMPTY_LINE },
]

export const htmlBlocks: MarkdownConfig = {
  parseBlock: [{
    name: 'HTMLBlock',
    parse(context, line) {
      const kind = KINDS.find(({ start }) => start.test(line.text.slice(line.pos)))
      if (!kind) return false

      const from = context.lineStart + line.pos
      const quoteMarks: Element[] = []
      let isComplete = false
      while (!isComplete) {
        isComplete = kind.end.test(line.text.slice(line.pos))
        if (!context.nextLine() || hasLeftContainer(context, line)) break
        if (kind.end === EMPTY_LINE) isComplete = EMPTY_LINE.test(line.text.slice(line.pos)) || isBlockLine(line.text)
        if (!isComplete) quoteMarks.push(...line.markers)
      }
      const name = kind.isComment ? 'CommentBlock' : 'HTMLBlock'
      context.addElement(context.elt(name, from, context.prevLineEnd(), quoteMarks))
      return true
    },
  }],
}

/** True when the line has left the quote or list around the block. Lezer tells this only by a hidden field. */
function hasLeftContainer(context: BlockContext, line: Line) {
  return (line as Line & { depth: number }).depth < context.depth
}
