import { beforeAll, describe, expect, test } from 'vitest'
import { getCodeColours, hasLoadedCodeLanguages, loadCodeLanguages } from '../../src/page/code-colours.ts'
import { renderHtml } from '../../src/page/html.ts'
import { parsePage } from '../../src/page/page.ts'
import { loadLanguages } from '../../src/highlight/highlight.ts'
import '../sample-blocks.ts'

beforeAll(async () => {
  await loadLanguages(['yaml', 'java', 'square'])
})

describe('code has its colours', () => {
  // Each colour is shown as class:text.
  test.each([
    ['😀\n```yaml\na: 12 # é\nb: 1\n```', 'key:a|number:12|comment:# é|key:b|number:1'],
    ['> ```yaml\n> a: 1\n> b: 2\n> ```', 'key:a|number:1|key:b|number:2'],
    ['- x\n  ```yaml\n  a:\n    b: 2\n  ```', 'key:a|key:b|number:2'],
    ['```yaml\r\na: 1\r\nb: 2\r\n```', 'key:a|number:1|key:b|number:2'],
    ['-\t```java\n\tint a;\n\n\t/* b\n\tc */\n\t```', 'keyword:int|comment:/* b|comment:c */'],
    [':::chapters\n### A\n```yaml\na: 1\n```\n:::', 'key:a|number:1'],
    ['```\na: 1\n```\n```nothing\na: 1\n```\n```yaml\n```', ''],
    ['```square\n12\n```', 'number:12'],
  ])('%j', (text, colours) => {
    const found = getCodeColours(parsePage(text), { from: 0, to: text.length })
      .map((colour) => `${colour.class.replace('code-', '')}:${text.slice(colour.from, colour.to)}`)
    expect(found.join('|')).toBe(colours)
  })
})

test('only the code in the part that was asked for has colours', () => {
  const page = parsePage('```yaml\na: 1\n```\n\nx\n\n```yaml\nb: 2\n```')
  const colours = getCodeColours(page, { from: 20, to: 40 })
  expect(colours[0]?.from).toBeGreaterThan(20)
})

test('the colours in a part are the same as in the whole page', () => {
  const page = parsePage('```yaml\na: |\n  b\n  c: 1\nd: "e"\nf: 2\n```')
  const all = getCodeColours(page, { from: 0, to: page.source.length })
  for (const { index: lineEnd } of page.source.matchAll(/$/gm)) {
    const expected = all.filter((colour) => colour.to <= lineEnd)
    expect(getCodeColours(page, { from: 0, to: lineEnd })).toEqual(expected)
  }
})

test('a page has its colours once the languages in it are loaded', async () => {
  const page = parsePage('- x\n  ```lua\n  if 1\n  ```\n\n```square\n1\n```')
  expect(hasLoadedCodeLanguages(page)).toBe(false)
  expect(renderHtml(page)).toContain('<code data-language="lua">if 1\n</code>')
  await loadCodeLanguages(page)
  expect(hasLoadedCodeLanguages(page)).toBe(true)
  expect(renderHtml(page)).toContain('<code><span class="code-keyword">if</span>')
})
