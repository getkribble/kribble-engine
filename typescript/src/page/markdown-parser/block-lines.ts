// Lines that open and close blocks, such as :::tabs and :::. The parser finds them, because only it knows where code
// and comments are.

import type { MarkdownConfig } from '@lezer/markdown'
import type { Range } from '../markdown.ts'

export interface BlockLine extends Range {
  type: 'block-line'
  /** Empty for a closing line. */
  name: string
  title: string
}

const BLOCK_LINE = /^:::(?:[ \t]*| ?([a-z][a-z0-9-]*)(?:[ \t](.*))?)$/i

/** Block lines start at the left edge, so they are never in a list or a quote, and end an open one. */
export const blockLines: MarkdownConfig = {
  defineNodes: [{ name: 'BlockLine', block: true }],
  parseBlock: [{
    name: 'BlockLine',
    before: 'LinkReference',
    parse(context, line) {
      if (!isBlockLine(line.text)) return false
      const from = context.lineStart
      const to = from + line.text.length
      context.nextLine()
      context.addElement(context.elt('BlockLine', from, to))
      return true
    },
    endLeaf: (_context, line) => isBlockLine(line.text),
  }],
}

export function isBlockLine(line: string) {
  return BLOCK_LINE.test(line)
}

export function readBlockLine(line: string) {
  const [, name = '', title = ''] = BLOCK_LINE.exec(line)!
  return { name: name.toLowerCase(), title: title.trim() }
}
