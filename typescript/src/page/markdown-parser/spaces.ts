import type { MarkdownConfig } from '@lezer/markdown'

const SPACE = ' '.charCodeAt(0)
const LINE_BREAK = '\n'.charCodeAt(0)

/**
 * Skips spaces in the middle of a line. Lezer's rule for hard line breaks searches the end of the spaces from each of
 * them, which takes half a minute for 200,000.
 */
export const spacesInLines: MarkdownConfig = {
  parseInline: [{
    name: 'SpacesInLine',
    before: 'HardBreak',
    parse(context, next, position) {
      if (next !== SPACE) return -1
      let end = position
      while (context.char(end) === SPACE) end++
      return context.char(end) === LINE_BREAK ? -1 : end
    },
  }],
}
