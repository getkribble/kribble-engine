import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { BlockDefinition } from '../../src/blocks/block.ts'
import { addBlocks } from '../../src/blocks/known-blocks.ts'
import { drawPicture, isDrawing } from '../../src/page/drawings.ts'
import { renderHtml } from '../../src/page/html.ts'
import { parsePage } from '../../src/page/page.ts'
import { toPrintDocument } from '../../src/page/print.ts'
import { getProblems } from '../../src/page/problems.ts'
import '../sample-blocks.ts'

function print(text: string) {
  return toPrintDocument(parsePage(text), 'a.md').blocks
}

test.each([
  [
    'parts, and what is before them',
    ':::chapters\nx\n### A\none\n#### Inside\n### B\n:::',
    '<p>x</p><ol class="chapters"><li id="a"><b>A</b><p>one</p><h4 id="inside">Inside</h4></li><li id="b"><b>B</b></li></ol>',
  ],
  ['no parts', ':::chapters\nx\n:::', '<p>x</p>'],
  ['a title', ':::box <T>\n**x**\n:::', '<aside><b>&lt;T&gt;</b><p><strong>x</strong></p></aside>'],
  [
    'blocks in blocks',
    ':::chapters\n### A\n:::box T\n### In the box\n:::\n:::',
    '<ol class="chapters"><li id="a"><b>A</b><aside><b>T</b><h3 id="in-the-box">In the box</h3></aside></li></ol>',
  ],
  ['text', '```shout\na <b>\n```', '<p class="shout">A &lt;B&gt;</p>'],
])('a block becomes HTML: %s', (_, text, html) => {
  expect(renderHtml(parsePage(text))).toBe(html)
})

test('a drawing is there for light and dark pages', () => {
  const code = { language: 'square', name: '', text: '7' }
  const { svg, width, height } = drawPicture(code, 'dark')
  expect([width, height]).toEqual([7, 7])
  expect(renderHtml(parsePage('```square\n7\n```'))).toBe(
    `<figure class="square"><div class="on-light">${drawPicture(code, 'light').svg}</div><div class="on-dark">${svg}</div></figure>`,
  )
})

test('there is no picture of code that is not drawn', () => {
  expect(['square', 'shout', 'go'].map(isDrawing)).toEqual([true, false, false])
  expect(drawPicture({ language: 'shout', name: '', text: 'x' }, 'light')).toEqual({ svg: '', width: 0, height: 0 })
})

test('a document has the content of a block, whatever the block says about that', () => {
  const [heading, chapter, text] = print('# T\n\n## H\n\n:::chapters\n### A\none\n:::')
  expect(heading).toMatchObject({ type: 'heading' })
  expect(chapter).toMatchObject({ type: 'block-title', runs: [{ text: 'A' }], id: 'a', indent: 0 })
  expect(text).toMatchObject({ type: 'text', runs: [{ text: 'one' }], indent: 1 })
  expect(print(':::box T\nx\n:::')).toMatchObject([{ type: 'block-title', runs: [{ text: 'T' }] }, { type: 'text', indent: 1 }])
  expect(print('```shout\nx\n```')).toMatchObject([{ type: 'code', text: 'x\n' }])
  expect(print('```square\n7\n```')).toMatchObject([{ type: 'picture', picture: { description: 'Square' } }])
})

describe('a block with a mistake in its code', () => {
  beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}))
  afterEach(() => void vi.restoreAllMocks())
  const page = parsePage('# T\n\n:::broken\nx\n### A\none\n:::')

  test('still shows its content', () => {
    expect(renderHtml(page)).toBe('<h1 id="t">T</h1><p>x</p><h3 id="a">A</h3><p>one</p>')
  })

  test('is still in documents', () => {
    expect(toPrintDocument(page, 'a.md').blocks).toMatchObject([
      { runs: [{ text: 'x' }] },
      { type: 'block-title', runs: [{ text: 'A' }] },
      { runs: [{ text: 'one' }] },
    ])
  })

  test('is a problem', () => {
    expect(getProblems(parsePage('# T\n\n:::broken\n### A\n:::'))).toEqual([
      { line: 3, message: 'This block failed: a mistake in its code' },
    ])
  })
})

test('two blocks cannot have the same name, and not every name works', () => {
  const createBlock = (name: string): BlockDefinition => ({ kind: 'text', name, toHtml: () => '' })
  const block = createBlock('mine')
  addBlocks([block])
  addBlocks([block]) // the same block again is allowed
  expect(() => addBlocks([createBlock('mine')])).toThrow('two blocks')
  expect(() => addBlocks([createBlock('My block')])).toThrow('lowercase letters')
})
