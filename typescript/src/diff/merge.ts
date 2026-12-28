import { findMatches, splitLines } from './matches.ts'

/** A part of a merged text. For a conflict, `text` is empty, and `mine` and `theirs` have both versions. */
export interface MergeSegment {
  text: string
  isConflict: boolean
  mine: string
  theirs: string
}

/** Undefined when there is a conflict. */
export function merge(base: string, mine: string, theirs: string): string | undefined {
  const segments = mergeSegments(base, mine, theirs)
  return segments.some((segment) => segment.isConflict) ? undefined : segments.map((segment) => segment.text).join('')
}

export function mergeSegments(base: string, mine: string, theirs: string): MergeSegment[] {
  const baseLines = splitLines(base)
  const myLines = splitLines(mine)
  const theirLines = splitLines(theirs)
  const mineByBase = matchLines(baseLines, myLines)
  const theirsByBase = matchLines(baseLines, theirLines)

  const segments: MergeSegment[] = []
  let baseStart = 0
  let myStart = 0
  let theirStart = 0
  while (true) {
    // The next line that all three have. The lines before it were changed by at least one side.
    let common = baseStart
    while (common < baseLines.length && !(mineByBase.has(common) && theirsByBase.has(common))) common++
    const myEnd = mineByBase.get(common) ?? myLines.length
    const theirEnd = theirsByBase.get(common) ?? theirLines.length

    const baseText = baseLines.slice(baseStart, common).join('')
    const myText = myLines.slice(myStart, myEnd).join('')
    const theirText = theirLines.slice(theirStart, theirEnd).join('')
    if (myText === theirText || theirText === baseText) appendText(segments, myText)
    else if (myText === baseText) appendText(segments, theirText)
    else segments.push({ text: '', isConflict: true, mine: myText, theirs: theirText })

    if (common === baseLines.length) return segments
    appendText(segments, baseLines[common]!)
    baseStart = common + 1
    myStart = myEnd + 1
    theirStart = theirEnd + 1
  }
}

/** Extends the last segment, or starts a new one after a conflict. */
function appendText(segments: MergeSegment[], text: string) {
  if (text === '') return
  const last = segments.at(-1)
  if (last && !last.isConflict) last.text += text
  else segments.push({ text, isConflict: false, mine: '', theirs: '' })
}

/** The line in the other text for each line of the base that it has. */
function matchLines(base: string[], other: string[]) {
  const otherByBase = new Map<number, number>()
  for (const { aStart, bStart, length } of findMatches(base, other)) {
    for (let i = 0; i < length; i++) otherByBase.set(aStart + i, bStart + i)
  }
  return otherByBase
}
