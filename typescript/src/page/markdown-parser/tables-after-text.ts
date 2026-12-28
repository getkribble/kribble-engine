// A table can follow a paragraph without an empty line. Lezer only detects that when the paragraph has no |.

import type { MarkdownConfig } from '@lezer/markdown'
import { isDashesLine } from '../tables.ts'

export const tablesAfterText: MarkdownConfig = {
  parseBlock: [{
    name: 'TableAfterText',
    endLeaf(context, line, paragraph) {
      const startsTable = line.text.includes('|') && isDashesLine(context.peekLine())
      // First, because it is asked for each line and the paragraph can be long.
      if (!startsTable) return false
      const isTableAlready = isDashesLine(paragraph.content.split('\n', 2)[1] ?? '')
      return !isTableAlready && !isDashesLine(line.text)
    },
  }],
}
