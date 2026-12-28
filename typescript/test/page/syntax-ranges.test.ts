import { describe, expect, test } from 'vitest'
import { parsePage } from '../../src/page/page.ts'
import { getSyntaxRanges } from '../../src/page/syntax-ranges.ts'
import '../sample-blocks.ts'

describe('every part of the text is found', () => {
  // Each range is shown as kind:text.
  test.each([
    ['## Árvíz 😀 **b**', 'heading:## Árvíz 😀 **b**|markup:## |bold:**b**|markup:**|markup:**'],
    [
      '[**w** x](a.md "t") y',
      'link:[**w** x](a.md "t")|markup:[|link-text:**w** x|bold:**w**|markup:**|markup:**|markup:](a.md "t")',
    ],
    ['*a **b***', 'italic:*a **b***|markup:*|bold:**b**|markup:**|markup:**|markup:*'],
    ['***b***', 'italic:***b***|markup:*|bold:**b**|markup:**|markup:**|markup:*'],
    ['***a** b*', 'italic:***a** b*|markup:*|bold:**a**|markup:**|markup:**|markup:*'],
    ['a \\* b\\\nc `\\*`', 'markup:\\|markup:\\|code:`\\*`|markup:`|markup:`'],
    ['`` a ` ``', 'code:`` a ` ``|markup:``|markup:``'],
    ['![x](a b.png)', ''],
    ['![x](<a b.png>)', 'image:![x](<a b.png>)'],
    ['see https://a.hu.', 'link:https://a.hu|link-text:https://a.hu'],
    ['- [x] a\n  1. b', 'item:-|task:[x]|item:1.'],
    ['> [!TIP]\n> a', 'callout:> [!TIP]\n> a|markup:> |markup:> '],
    ['> [!TIP]\n> ', 'callout:> [!TIP]\n> |markup:> |markup:> '],
    ['> a\n>\n\nb', 'quote:> a\n>|markup:> |markup:>'],
    ['> > a\n>\n> b', 'quote:> > a\n>\n> b|markup:> |quote:> a|markup:> |markup:>|markup:> '],
    [
      ':::chapters\n### A\nx\n:::',
      'block::::chapters\n### A\nx\n:::|block-open::::chapters|part:### A|markup:### |block-close::::',
    ],
    ['```square\n7\n```\nx', 'drawing:```square\n7\n```'],
    ['```go a.go\nx\n```', 'code-block:```go a.go\nx\n```'],
    ['|a|\n|-|\n|b|\n\nx', 'table:|a|\n|-|\n|b||cell:|a|row-end:||cell:|-|row-end:||cell:|b|row-end:|'],
    ['**x**\n|  |a|\n|-|-|\n|b|', 'bold:**x**|markup:**|markup:**|table:|  |a|\n|-|-|\n|b||cell:|  |cell:|a|row-end:||cell:|-|cell:|-|row-end:||cell:|b|row-end:|'],
    ['|\n-|', ''],
    ['|a|\r\n|-|\r\n\r\nx', 'table:|a|\r\n|-||cell:|a|row-end:||cell:|-|row-end:|'],
    ['a | b \n-|-', 'table:a | b \n-|-|cell:a |cell:| b|row-end: |cell:-|cell:|-'],
    // A column is being added.
    ['|a|b|\n|-|', 'table:|a|b|\n|-||cell:|a|cell:|b|row-end:||cell:|-|row-end:|'],
    ['> |*a*|b\n> |-|', 'quote:> |*a*|b\n> |-||table:> |*a*|b\n> |-||cell:> |*a*|markup:> |italic:*a*|markup:*|markup:*|cell:|b|cell:> |-|markup:> |row-end:|'],
    ['a\n\n---\n\nb', 'divider:---'],
    ['a\nb `c\nd`', 'line-wrap:\n|code:`c\nd`|markup:`|line-wrap:\n|markup:`'],
    ['- a  \n  b\r\n  c', 'item:-|item-indent:  |line-wrap:\r\n  '],
    ['> a\n> b\nc', 'quote:> a\n> b\nc|markup:> |line-wrap:\n> |markup:> |line-wrap:\n'],
    ['A\n===\nb', 'heading:A|markup:==='],
    ['---\nname: x\n---\na', 'settings:---\nname: x\n---'],
    [
      'a&#xA0; \\&amp; &nothing; `&lt;`&eacute;',
      'character:&#xA0;|markup:\\|code:`&lt;`|markup:`|markup:`|character:&eacute;',
    ],
    ['> # a', 'quote:> # a|heading:> # a|markup:> |markup:# '],
    ['> > a\n> > b', 'quote:> > a\n> > b|markup:> |quote:> a\n> > b|markup:> |line-wrap:\n> > |markup:> |markup:> '],
    ['**a*', 'italic:*a*|markup:*|markup:*'],
    ['a\nb\n---', 'heading:a\nb|markup:---'],
    ['a\nb ', 'line-wrap:\n'],
  ])('%j', (text, ranges) => {
    const found = getSyntaxRanges(parsePage(text))
      .filter(({ kind }) => kind !== 'paragraph') // in almost every text, and tested below
      .map(({ kind, from, to }) => `${kind}:${text.slice(from, to)}`)
    expect(found.join('|')).toBe(ranges)
  })
})

test.each([
  ['# A\nb \nc \n\nd', 'b \nc |d'],
  ['- [x] a\n  1. b\n\n     c', '[x] a|b|c'],
  ['> [!TIP]\n> a\nb', 'a\nb'],
  [':::chapters\n### A\nx\n:::', 'x'],
  // Tables aren't paragraphs, even with only their first line.
  ['|a|\n|-|\n\n|b|\n|', ''],
])('the paragraphs of %j', (text, paragraphs) => {
  const found = getSyntaxRanges(parsePage(text)).filter(({ kind }) => kind === 'paragraph')
  expect(found.map(({ from, to }) => text.slice(from, to)).join('|')).toBe(paragraphs)
})

test('lines of an item that have no marker know how far they are in', () => {
  const text = '- a\\\n  b\n\n  c\n  - d\n    e\\\n    f'
  const found = getSyntaxRanges(parsePage(text)).filter(({ kind }) => kind === 'item-indent')
  expect(found.map(({ to, level }) => `${text[to]}${level}`)).toEqual(['b1', 'c1', 'f2'])
})

test('the cells of a table know their line and their alignment', () => {
  const cells = getSyntaxRanges(parsePage('|a|b|\n|-|-:|\n|c|d|')).filter(({ kind }) => kind === 'cell')
  expect(cells.map(({ name, alignment }) => `${name ?? ''} ${alignment ?? ''}`.trim())).toEqual(
    ['header', 'header right', 'dashes', 'dashes right', '', 'right'],
  )
})

// Editors show the HTML only of complete blocks, so that an unfinished block doesn't take the rest of the page.
test.each([
  [':::chapters\n### A\n:::', true],
  [':::chapters\n### A', false],
  [':::magic\nx\n:::', false],
  ['|a|\n|-|', true],
  ['|a|b|\n|-|', false],
  ['```shout\nbar\n```', true],
  ['```go\nx\n```', false],
  ['> x', false],
])('%j is drawn: %s', (text, isDrawn) => {
  expect(getSyntaxRanges(parsePage(text))[0]?.drawn ?? false).toBe(isDrawn)
})

test('ranges have the details that editors need', () => {
  const text = '- a\n  1. [b](c.md)\n\n:::box More\n```go d.go\n```\n:::'
  const details = getSyntaxRanges(parsePage(text)).map(({ from, to, ...rest }) => rest)
  expect(details).toContainEqual({ kind: 'item', level: 2, name: 'ordered' })
  expect(details).toContainEqual({ kind: 'link', name: 'c.md' })
  expect(details).toContainEqual({ kind: 'block-open', name: 'box', title: 'More' })
  expect(details).toContainEqual({ kind: 'code-block', name: 'go', title: 'd.go' })
})
