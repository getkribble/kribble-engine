import { describe, expect, test } from 'vitest'
import { renderHtml } from '../../src/page/html.ts'
import { parsePage } from '../../src/page/page.ts'
import '../sample-blocks.ts'

const COPY_BUTTON = '<button type="button" class="copy" aria-label="Copy the code"></button>'

describe('a page becomes HTML', () => {
  test.each([
    [
      'text',
      'Hi **you** and *me*, `code` & ~~no~~.',
      '<p>Hi <strong>you</strong> and <em>me</em>, <code>code</code> &amp; <del>no</del>.</p>',
    ],
    [
      'a block ends a list',
      '- a\n:::box T\n- b\n:::',
      '<ul><li>a</li></ul><aside><b>T</b><ul><li>b</li></ul></aside>',
    ],
    [
      'callout',
      '> [!WARNING]\n> Back up **first**.',
      '<div class="callout warning"><p class="callout-title">Warning</p><p>Back up <strong>first</strong>.</p></div>',
    ],
    [
      'callout in lowercase',
      '> [!note]\n> text',
      '<div class="callout note"><p class="callout-title">Note</p><p>text</p></div>',
    ],
    ['unknown callout', '> [!info]\n> text', '<blockquote><p>[!info]\ntext</p></blockquote>'],
    [
      'html is text',
      'Use /quest <player> now\n\n<b>x</b>\n\n<!-- hidden -->',
      '<p>Use /quest &lt;player&gt; now</p><p>&lt;b&gt;x&lt;/b&gt;</p>',
    ],
    ['unsafe address', '[x](javascript:alert(1))', '<p><a href="#">x</a></p>'],
    ['file alone', '[Prices](_assets/p.xlsx)', '<a class="file" download href="_assets/p.xlsx">Prices</a>'],
    ['file in a sentence', 'See [Prices](_assets/p.xlsx).', '<p>See <a href="_assets/p.xlsx">Prices</a>.</p>'],
    [
      'video alone',
      '[Trailer](_assets/t.mp4)',
      '<video controls preload="metadata" src="_assets/t.mp4" title="Trailer"></video>',
    ],
    ['unknown block', ':::magic\ntext\n:::', '<p>text</p>'],
    ['never closed', ':::box T\ntext', '<aside><b>T</b><p>text</p></aside>'],
    ['stray close', 'text\n\n:::', '<p>text</p><p>:::</p>'],
    ['settings don\'t show', '---\ndescription: There\norder: 1\n---\n# Hi', '<h1 id="hi">Hi</h1>'],
    ['escaped entities', 'a & b \\&copy; &copy; &#169;', '<p>a &amp; b &amp;copy; © ©</p>'],
    [
      'windows lines',
      ':::chapters\r\n### A\r\none\r\n:::\r\n',
      '<ol class="chapters"><li id="a"><b>A</b><p>one</p></li></ol>',
    ],
    ['a link with brackets in its text', '[see [1]](a.md)', '<p><a href="a.md">see [1]</a></p>'],
    ['a name without an address', '[a][b] [c]', '<p>[a][b] [c]</p>'],
    ['a name with an address below', '[a][b] [b]\n\n[b]: <c d.md>', '<p><a href="c d.md">a</a> <a href="c d.md">b</a></p>'],
    ['an address in a link', '[https://a.hu/\\_b](c.md)', '<p><a href="c.md">https://a.hu/_b</a></p>'],
    ['one ~, two, and more', '~a~ ~~b~~ ~~~c~~~ (~5) ~6', '<p><del>a</del> <del>b</del> ~~~c~~~ (~5) ~6</p>'],
    ['HTML in a quote', '> <p>\n> a\n>\n> b', '<blockquote><p>&lt;p&gt;\na</p><p>b</p></blockquote>'],
    ['HTML in a block', ':::box T\n<p>\n:::\nb', '<aside><b>T</b><p>&lt;p&gt;</p></aside><p>b</p>'],
  ])('%s', (_, text, html) => {
    expect(renderHtml(parsePage(text))).toBe(html)
  })

  test('block lines in code are code', () => {
    expect(renderHtml(parsePage('```\n:::chapters\n```'))).toBe(`<div class="code">${COPY_BUTTON}<pre><code>:::chapters\n</code></pre></div>`)
  })
})

describe('code keeps the spaces that are its own', () => {
  test.each([
    ['in a list', '- ```\n  a\n    b\n\n  c\n  ```', 'a\n  b\n\nc\n'],
    ['after a tab that a list ends in', '- ```\n\ta\n  ```', '  a\n'],
    ['in a quote in a list', '1. > ```\n   > a\n   >  b\n   > ```', 'a\n b\n'],
    ['with an indented fence', '  ```\n  a\n    b\n c\n  ```', 'a\n  b\nc\n'],
    ['without a fence', 'x\n\n    a\n\n      b', 'a\n\n  b\n'],
    ['with Windows lines', '```\r\na\r\n\r\nb\r\n```\r\n', 'a\n\nb\n'],
    ['never closed', '```\na', 'a\n'],
    ['empty', '```\n```', ''],
  ])('%s', (_, text, code) => {
    const html = renderHtml(parsePage(text))
    expect(html.slice(html.indexOf('<code>') + '<code>'.length, html.indexOf('</code>'))).toBe(code)
  })
})

describe('elements say which line they are from', () => {
  // Each marked element is shown as tag:line.
  test.each([
    ['# A\n\none\ntwo\n\n- b\n- c\n  - d\n\n---', 'h1:1 p:3 ul:6 li:6 li:7 ul:8 li:8 hr:10'],
    ['---\nicon: x\n---\n\n# A', 'h1:5'],
    ['x\n\n|a|\n|-|\n|b|\n|c|', 'p:1 div:3 tr:3 tr:5 tr:6'],
    ['> a\n>\n> b\n\n> [!TIP]\n> c', 'blockquote:1 p:1 p:3 div:5 p:6'],
    ['x\n```go\na\n```\n\n```square\n7\n```', 'p:1 div:2 pre:3 figure:6'],
    ['- a\n\n  ```\n  b\n  ```', 'ul:1 li:1 p:1 div:3 pre:4'],
    ['x\n\n:::chapters\n### A\na\n### B\n:::', 'p:1 ol:3 li:4 p:5 li:6'],
    [':::box T\nb\n:::\n```shout\nx\n```', 'aside:1 p:2 p:4'],
    ['[Prices](p.xlsx)\n\n[T](t.mp4)', 'a:1 video:3'],
    ['# A\r\n\r\nb', 'h1:1 p:3'],
  ])('%j', (text, marks) => {
    const html = renderHtml(parsePage(text), { hasLineMarks: true })
    const found = [...html.matchAll(/<(\w+)[^>]* data-line="(\d+)"/g)].map(([, tag, line]) => `${tag}:${line}`)
    expect(found.join(' ')).toBe(marks)
  })
})

test('links lead to where the page is shown', () => {
  const page = parsePage('[a](../b%20c.md#d) ![e](f.png) [g](https://h.hu) [i](#j)')
  const html = renderHtml(page, {
    path: 'guides/quests.md',
    getPageAddress: (path) => '/pages/' + path,
    getFileAddress: (path) => '/files/' + path,
  })
  const addresses = [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map(([, address]) => address)
  expect(addresses).toEqual(['/pages/b%20c.md#d', '/files/guides/f.png', 'https://h.hu', '#j'])
})

test('a website lists only the headings of the page itself', () => {
  const html = renderHtml(parsePage('# A\n\n## B\n\n:::box T\n## C\n:::'), { hasHeadingLinks: true })
  expect(html).toContain('<h1>A <a class="header-anchor" id="a" href="#a"')
  expect(html).toContain('<h2 id="b">B <a class="header-anchor" href="#b"')
  expect(html).toContain('<div class="h2" role="heading" aria-level="2" id="c">C</div>')
})
