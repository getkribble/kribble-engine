import { expect, test } from 'vitest'
import { checkPageFolder } from '../../src/page-folder/check.ts'
import '../sample-blocks.ts'

test('finds links that lead nowhere', () => {
  const pages = new Map([
    ['index.md', '# Home\n\n[a](guides/a.md#here) [b](guides/a.md#gone) [c](gone.md)\n[d](guides) [g](guides/) [h](./) ![e](map.png) [f](#home)'],
    ['guides/a.md', '# A\n\n## Here\n\n:::box More'],
  ])
  const problems = checkPageFolder({ root: '', pages, files: new Set(['map.png']) })
  expect(problems.map(({ path, line, message }) => `${path}:${line}: ${message}`)).toEqual([
    expect.stringMatching(/^guides\/a\.md:5: .*never closed/),
    'index.md:3: guides/a.md has no heading #gone.',
    'index.md:3: There is nothing at gone.md.',
    'index.md:4: guides is a folder. Write a / at the end.',
  ])
})
