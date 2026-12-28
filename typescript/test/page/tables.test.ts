import { expect, test } from 'vitest'
import { parsePage } from '../../src/page/page.ts'
import { getTableLayouts } from '../../src/page/tables.ts'

// Cells are shown between slashes, rows on lines of their own.
test.each([
  ['é 😀\n\n| a | b |\n|:-|--:|\n| `x` ||', 'left right\n a / b \n:-/--:\n `x` /'],
  ['a|b\r\n-|:-:\r\nc \\| d|e\r\n\r\nx', ' center\na/b\n-/:-:\nc \\| d/e'],
  ['> |a|\n> |-|\n> |b|c|', '\na\n-\nb/c'],
  ['- |a|\n  |-|', '\na\n-'],
  ['a | b\nc\n|d|\n|-|', '\nd\n-'],
])('%j', (text, layout) => {
  const [table, ...others] = getTableLayouts(parsePage(text))
  const rows = table!.rows.map((row) => row.map(({ from, to }) => text.slice(from, to)).join('/'))
  expect([table!.alignments.join(' '), ...rows].join('\n')).toBe(layout)
  expect(others).toEqual([])
})
