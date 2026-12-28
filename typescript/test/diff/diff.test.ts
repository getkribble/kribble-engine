import { expect, test } from 'vitest'
import { diffLines } from '../../src/diff/diff-lines.ts'
import { merge, mergeSegments } from '../../src/diff/merge.ts'

const BASE = 'a\nb\nc\nd\ne\n'

test.each([
  ['different lines', 'A\nb\nc\nd\ne\n', 'a\nb\nc\nd\nE\n', 'A\nb\nc\nd\nE\n'],
  ['the same change', 'a\nX\nc\nd\ne\n', 'a\nX\nc\nd\ne\n', 'a\nX\nc\nd\ne\n'],
  ['added and removed lines', 'a\nb\nnew\nc\nd\ne\n', 'a\nb\nc\ne\n', 'a\nb\nnew\nc\ne\n'],
  ['only their change', BASE, 'x\n', 'x\n'],
])('merges %s', (_, mine, theirs, merged) => {
  expect(merge(BASE, mine, theirs)).toBe(merged)
})

test('does not merge two changes of the same line', () => {
  expect(merge(BASE, 'a\nX\nc\nd\ne\n', 'a\nY\nc\nd\ne\n')).toBeUndefined()
})

test('shows where the conflicts are', () => {
  expect(mergeSegments('a\nb\nc\nd\n', 'a\nX\nc\nd\nmine\n', 'a\nY\nc\nd\n')).toEqual([
    { text: 'a\n', isConflict: false, mine: '', theirs: '' },
    { text: '', isConflict: true, mine: 'X\n', theirs: 'Y\n' },
    { text: 'c\nd\nmine\n', isConflict: false, mine: '', theirs: '' },
  ])
})

function createRandom(seed: number) {
  return (limit: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return Math.floor((seed / 2147483648) * limit)
  }
}

test('loses nothing, whatever the texts are', () => {
  const random = createRandom(1)
  const createText = () => Array.from({ length: random(30) }, () => 'abcd'[random(4)] + '\n').join('')
  for (let i = 0; i < 20_000; i++) {
    const base = createText()
    const other = createText()
    const changes = diffLines(base, other)
    const joinWithout = (kind: string) => changes.filter((c) => c.kind !== kind).map((c) => c.text).join('')
    const result = [joinWithout('added'), joinWithout('removed'), merge(base, other, base), merge(base, base, other)]
    if (result.join('|') !== [base, other, other, other].join('|')) expect({ base, other, result }).toBeUndefined()
  }
})
