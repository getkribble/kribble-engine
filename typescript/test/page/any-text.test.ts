import { expect, test } from 'vitest'
import { getCodeColours } from '../../src/page/code-colours.ts'
import { renderHtml } from '../../src/page/html.ts'
import { getPageInfo } from '../../src/page/info.ts'
import { relink } from '../../src/page/links.ts'
import { parsePage } from '../../src/page/page.ts'
import { getProblems } from '../../src/page/problems.ts'
import { toPrintDocument } from '../../src/page/print.ts'
import { getSyntaxRanges } from '../../src/page/syntax-ranges.ts'
import '../sample-blocks.ts'

const PIECES = [
  '\n', '\n', '\n\n', '\r\n', ' ', '  ', '\t', 'a', 'b c', '😀', '# ', '> ', '- ', '1. ', '- [ ] ', '```', '```yaml\n', '~~~', ':::', ':::chapters\n',
  ':::box T\n', '```square\n', '### ', '|', '|-|', '---', '===', '*', '**', '_', '~~', '~', '`', '[', ']', '(', ')', '](x.md)', '![', '[a]: b', '<', '>', '<p>',
  '<!--', '-->', '\\', '&amp;', '&#13;', '&', 'https://a.hu', 'a@b.hu', '[!TIP]', ':', '"',
]

/** The same numbers in every run, to reproduce failures. */
function createRandom(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32
    return seed / 2 ** 32
  }
}

function askEverything(text: string) {
  const page = parsePage(text)
  return {
    html: renderHtml(page, { hasLineMarks: true }),
    siteHtml: renderHtml(page, { hasHeadingLinks: true }),
    info: getPageInfo(page, 'a/b.md'),
    print: toPrintDocument(page, 'a/b.md'),
    problems: getProblems(page),
    ranges: getSyntaxRanges(page),
    colours: getCodeColours(page, { from: 0, to: text.length }),
  }
}

test('random texts are pages', () => {
  const random = createRandom(1)
  for (let i = 0; i < 3000; i++) {
    const text = Array.from({ length: 1 + random() * 25 }, () => PIECES[Math.floor(random() * PIECES.length)]).join('')
    const { html, siteHtml, ranges, colours } = askEverything(text)
    expect(html + siteHtml).not.toContain('\r')
    for (const { from, to } of [...ranges, ...colours]) {
      const isInText = from >= 0 && from <= to && to <= text.length
      if (!isInText) expect.fail(`${JSON.stringify(text)} has a range from ${from} to ${to}`)
    }
    expect(relink(text, { from: 'a.md', to: 'a.md', newPaths: new Map() })).toBe(text)
  }
})

test('long texts of one kind are read quickly', () => {
  const texts = [
    `a${' '.repeat(200_000)}b`,
    `---\n${' '.repeat(200_000)}b\n---`,
    '[a]('.repeat(20_000),
    'a|\n'.repeat(30_000),
  ]
  const start = performance.now()
  for (const text of texts) parsePage(text)
  expect(performance.now() - start).toBeLessThan(1000)
})

// Editors query one parsed page many times, so no query may change it.
test('asking twice gives the same answers', () => {
  const page = parsePage('# A\n\n> [!TIP]\n> b\n\n:::chapters\n### A\n```yaml\na: 1\n```\n:::\n\n:::box B\n- [A](a.md): x\n:::\n\n:::chapters\nx')
  const ask = () => [renderHtml(page), getSyntaxRanges(page), getPageInfo(page, 'a.md'), toPrintDocument(page, 'a.md'), getProblems(page)]
  expect(ask()).toEqual(ask())
})
