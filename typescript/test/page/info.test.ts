import { expect, test } from 'vitest'
import { getPageAddress } from '../../src/page/addresses.ts'
import { getPageInfo } from '../../src/page/info.ts'
import { getLinks, relink } from '../../src/page/links.ts'
import { parsePage } from '../../src/page/page.ts'
import { withSetting } from '../../src/page/settings.ts'
import { hasOnlyTitle, withTitle } from '../../src/page/titles.ts'
import '../sample-blocks.ts'

test('the server learns everything about a page', () => {
  const text = [
    '# Top',
    'See [a](../b/a.md#x), [web](https://x.hu) and ![p](_assets/p%20q.png).',
    ':::chapters\n### Mac\nbrew\n:::',
    '## Next',
    '[r]: other.md',
  ].join('\n\n')
  expect(getPageInfo(parsePage(text), 'guides/quests.md')).toEqual({
    title: 'Top',
    description: 'See a, web and p.',
    order: null,
    links: ['b/a.md', 'guides/_assets/p q.png', 'guides/other.md'],
    headings: [{ level: 1, text: 'Top', id: 'top', line: 1 }, { level: 2, text: 'Next', id: 'next', line: 10 }],
    text: 'Top\nSee a, web and p.\nMac\nbrew\nNext',
  })
})

test('settings are part of what the server learns', () => {
  const text = '---\nstatus: "\\u2764"\norder: 3\ndescription: \'it\'\'s\'\nnumber: D-1\n---\n# A'
  const info = getPageInfo(parsePage(text), 'a.md')
  expect(info).toMatchObject({ order: 3, description: "it's", other: { status: '❤', number: 'D-1' } })
})

test.each([['a/b.md', 'b'], ['a/index.md', 'a'], ['index.md', 'index']])('a page at %s without a title is called %s', (path, title) => {
  expect(getPageInfo(parsePage('x'), path).title).toBe(title)
})

const longText = 'word '.repeat(40)

test.each([
  ['# T\n\nFirst **words**\nhere.\n\nMore', 'First words here.'],
  ['---\ndescription: Own\n---\n# T\n\nText', 'Own'],
  ['# T\n\n:::chapters\n### A\nin\n:::\n\nafter', 'after'],
  ['# T\n\n- list', ''],
  ['# T\n\n' + longText, longText.slice(0, 160).trim() + '…'],
])('the description of %j', (text, description) => {
  expect(getPageInfo(parsePage(text), 'a.md').description).toBe(description)
})

test('links to a page that moved are rewritten, and nothing else', () => {
  const newPaths = new Map([['guides/quests.md', 'play/All quests.md']])
  const text = '[q](quests.md#r) ![i](_assets/i.png) [w](https://a.hu) `[q](quests.md)`\n\n[d]: quests.md'
  expect(relink(text, { from: 'guides/a.md', to: 'guides/a.md', newPaths })).toBe(
    '[q](<../play/All quests.md#r>) ![i](_assets/i.png) [w](https://a.hu) `[q](quests.md)`\n\n[d]: <../play/All quests.md>',
  )
  const movedPage = { from: 'guides/quests.md', to: 'play/All quests.md', newPaths }
  expect(relink('[o](a.md) ![i](_assets/i.png)', movedPage)).toBe('[o](../guides/a.md) ![i](../guides/_assets/i.png)')
})

test('moving keeps what else is in an address', () => {
  const newPaths = new Map([['C.md', 'C# 100%.md'], ['a.pdf', 'files/a.pdf']])
  expect(relink('[c](C.md) [p](a.pdf?page=2#x) [f](docs/)', { from: 'b.md', to: 'b.md', newPaths })).toBe(
    '[c](<C%23 100%25.md>) [p](files/a.pdf?page=2#x) [f](docs/)',
  )
  expect(relink('[f](docs/) [t](./) [n](docs/n%23.md)', { from: 'b.md', to: 'docs/b.md', newPaths: new Map() })).toBe(
    '[f](./) [t](../) [n](n%23.md)',
  )
})

test('links have their lines', () => {
  expect(getLinks(parsePage('a\n[b](c.md#d)\n[e](#f)\n[g](https://h.hu)'), 'a/i.md')).toMatchObject([
    { path: 'a/c.md', headingId: 'd', line: 2 },
    { path: 'a/i.md', headingId: 'f', line: 3 },
  ])
})

test.each([['index.md', ''], ['a/index.md', 'a/'], ['a/b.md', 'a/b'], ['my-index.md', 'my-index']])('%s is at %j', (path, address) => {
  expect(getPageAddress(path)).toBe(address)
})

test.each([
  ['# A\n', '---\norder: 5\n---\n\n# A\n'],
  ['---\r\nicon: x\r\n---\r\n# A', '---\nicon: x\norder: 5\n---\n# A'],
  ["---\norder: 1\nmine: 'a: b'\n---\n\n# A", "---\norder: 5\nmine: 'a: b'\n---\n\n# A"],
])('a setting is written into %j', (text, changed) => {
  expect(withSetting(text, 'order', '5')).toBe(changed)
})

test.each([
  ['# A\nb', 'x.md', '# A\nb'],
  ['b\n', 'folder/index.md', '# folder\n\nb\n'],
  ['---\ntitle: "T"\nicon: i\n---\nb', 'x.md', '---\nicon: i\n---\n\n# T\n\nb\n'],
])('%j at %s has a title', (text, path, changed) => {
  expect(withTitle(text, path)).toBe(changed)
})

test.each([['', true], ['# A', true], ['# A\n\nb', false], ['b', false]])('%j has nothing but a title: %s', (text, isEmpty) => {
  expect(hasOnlyTitle(parsePage(text))).toBe(isEmpty)
})
