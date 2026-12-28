import { findMatches, splitLines } from './matches.ts'

/** A run of lines that is in both texts, or only in one. */
export interface LineChange {
  kind: 'same' | 'added' | 'removed'
  text: string
}

export function diffLines(from: string, to: string): LineChange[] {
  const oldLines = splitLines(from)
  const newLines = splitLines(to)
  const changes: LineChange[] = []
  const add = (kind: LineChange['kind'], lines: string[]) => {
    if (lines.length > 0) changes.push({ kind, text: lines.join('') })
  }

  // The first lines that aren't in changes yet.
  let oldStart = 0
  let newStart = 0
  for (const { aStart, bStart, length } of findMatches(oldLines, newLines)) {
    add('removed', oldLines.slice(oldStart, aStart))
    add('added', newLines.slice(newStart, bStart))
    add('same', oldLines.slice(aStart, aStart + length))
    oldStart = aStart + length
    newStart = bStart + length
  }
  add('removed', oldLines.slice(oldStart))
  add('added', newLines.slice(newStart))
  return changes
}
