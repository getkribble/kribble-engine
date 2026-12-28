import { expect, test } from 'vitest'
import { fitLines, shortenText, wrapText } from '../../src/site/text-fitting.ts'

const measure = (text: string) => text.length

test('breaks a text at its spaces', () => {
  expect(wrapText('one two  three', 7, measure)).toEqual(['one two', 'three'])
  expect(wrapText('incomprehensible a', 5, measure)).toEqual(['incomprehensible', 'a'])
  expect(wrapText('', 5, measure)).toEqual([])
})

test('cuts a text where it no longer fits, and marks that', () => {
  expect(shortenText('one, two', 5, measure)).toBe('one…')
  expect(shortenText('one', 3, measure)).toBe('one')
  expect(shortenText('one', 0, measure)).toBe('')
  expect(fitLines(['one', 'two', 'three'], 2, 7, measure)).toEqual(['one', 'two th…'])
})
