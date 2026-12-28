// Strikethrough with one ~ or two, as on GitHub. Lezer's own rule only supports two.

import { type MarkdownConfig, Strikethrough } from '@lezer/markdown'

const TILDE = '~'.charCodeAt(0)
const PUNCTUATION = /[\p{P}\p{S}]/u
const delimiters = [
  { resolve: 'Strikethrough', mark: 'StrikethroughMark' },
  { resolve: 'Strikethrough', mark: 'StrikethroughMark' },
]

export const strikethrough: MarkdownConfig = {
  defineNodes: (Strikethrough as MarkdownConfig).defineNodes,
  parseInline: [{
    name: 'Strikethrough',
    after: 'Emphasis',
    parse(context, next, position) {
      if (next !== TILDE) return -1
      let end = position
      while (context.char(end) === TILDE) end++

      const delimiter = delimiters[end - position - 1] // a pair needs the same number of them
      if (!delimiter) return end
      const before = context.slice(position - 1, position)
      const after = context.slice(end, end + 1)
      return context.addDelimiter(delimiter, position, end, touchesText(after, before), touchesText(before, after))
    },
  }],
}

/** As with the stars of bold text, ~ belongs to the side with a letter, or to both. */
function touchesText(side: string, otherSide: string) {
  if (isSpace(side)) return false
  return !PUNCTUATION.test(side) || isSpace(otherSide) || PUNCTUATION.test(otherSide)
}

function isSpace(character: string) {
  return character === '' || /\s/.test(character)
}
