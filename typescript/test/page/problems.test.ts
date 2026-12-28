import { expect, test } from 'vitest'
import { parsePage } from '../../src/page/page.ts'
import { getProblems } from '../../src/page/problems.ts'
import '../sample-blocks.ts'

test.each([
  ['# a\n\n:::chapters\n### A\n', 3, 'never closed'],
  [':::', 1, 'no open block'],
  [':::chapters\nx\n### A\n:::', 1, 'before the first heading'],
  [':::chapters\nx\n:::', 1, 'with a heading'],
  [':::box\nx\n:::', 1, 'needs a title'],
  [':::magic\n:::', 1, 'no block called “magic”. The blocks are chapters, box and broken.'],
  [':::warning\nx\n:::', 1, 'Write a callout as a quote'],
  ['# x\n\n> [!info]\n> x', 3, 'no callout called “info”'],
  ['> [!NOTE] x\n> y', 1, 'on the line after [!NOTE]'],
  [':::chapters os\n### A\n:::', 1, "can't have a title. Give each part"],
  ['# x\n\n|a|b|c|\n|-|-|\n|d|', 3, 'has 3 columns, but the line with the dashes has 2'],
  ['# x\n\n```square\nq\n```', 4, 'Square: the size'],
  ['---\norder: 1\n---\n\nx\n# y', 5, 'Start the page'],
])('%j has a problem in line %i', (text, line, message) => {
  const problems = getProblems(parsePage(text))
  expect(problems[0]?.line).toBe(line)
  expect(problems.map((problem) => problem.message).join('\n')).toContain(message)
})

test('a good page has no problems', () => {
  expect(getProblems(parsePage('# A\n\n:::chapters\n### B\nc\n:::\n\n> [!TIP]\n> d'))).toEqual([])
})
