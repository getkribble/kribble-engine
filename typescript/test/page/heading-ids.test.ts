import { expect, test } from 'vitest'
import { getPageInfo } from '../../src/page/info.ts'
import { parsePage } from '../../src/page/page.ts'

test('the ids of headings stay as they are in links that people have shared', () => {
  const { headings } = getPageInfo(parsePage('# ΟΔΟΣ\n\n## İki & Üç\n\n## a_b-c (1)\n\n## İki & Üç'), 'a.md')
  expect(headings.map(({ id }) => id)).toEqual(['οδοσ', 'iki--üç', 'a_b-c-1', 'iki--üç-1'])
})
