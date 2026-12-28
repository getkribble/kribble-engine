/** A run of equal lines: `length` lines from `aStart` in one text, and from `bStart` in the other. */
export interface Match {
  aStart: number
  bStart: number
  length: number
}

/** Keeps the line endings. */
export function splitLines(text: string) {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? []
}

/** Matches the common start and end first, and the rest with Myers' algorithm. */
export function findMatches(a: string[], b: string[]): Match[] {
  const shorter = Math.min(a.length, b.length)
  let prefix = 0
  while (prefix < shorter && a[prefix] === b[prefix]) prefix++
  let suffix = 0
  while (suffix < shorter - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++

  const middle = findMyersMatches(a.slice(prefix, a.length - suffix), b.slice(prefix, b.length - suffix))
  return [
    { aStart: 0, bStart: 0, length: prefix },
    ...middle.map((match) => ({ ...match, aStart: match.aStart + prefix, bStart: match.bStart + prefix })),
    { aStart: a.length - suffix, bStart: b.length - suffix, length: suffix },
  ].filter((match) => match.length > 0)
}

/** Stops above this number of edits: such texts share little, and the search needs too much memory. */
const MAX_EDITS = 2000

/**
 * Finds the lines that the shortest list of edits from a to b leaves alone, with the algorithm of Myers, "An O(ND)
 * Difference Algorithm and Its Variations".
 *
 * In a grid with a's lines along x and b's along y, a step right removes a line, a step down adds one, and a diagonal
 * step keeps an equal one at no cost. The diagonal of a point is x - y. furthestX holds the furthest point on each
 * diagonal for a number of edits.
 */
function findMyersMatches(a: string[], b: string[]): Match[] {
  if (a.length === 0 || b.length === 0) return []
  const limit = Math.min(a.length + b.length, MAX_EDITS)
  const furthestX = new FurthestX(limit)
  const history: FurthestX[] = [] // furthestX before each number of edits
  for (let edits = 0; edits <= limit; edits++) {
    history.push(furthestX.copy())
    for (let diagonal = -edits; diagonal <= edits; diagonal += 2) {
      let x = furthestX.comesFromAbove(diagonal, edits) ? furthestX.get(diagonal + 1) : furthestX.get(diagonal - 1) + 1
      while (x < a.length && x - diagonal < b.length && a[x] === b[x - diagonal]) x++
      furthestX.set(diagonal, x)
      if (x >= a.length && x - diagonal >= b.length) return followBack(history, a.length, b.length)
    }
  }
  return []
}

/** The furthest x on each diagonal of the grid. */
class FurthestX {
  constructor(
    private readonly limit: number,
    private readonly values = new Int32Array(2 * limit + 2),
  ) {}

  copy() {
    return new FurthestX(this.limit, this.values.slice())
  }

  get(diagonal: number) {
    return this.values[this.limit + diagonal]! // diagonals can be negative
  }

  set(diagonal: number, x: number) {
    this.values[this.limit + diagonal] = x
  }

  /** True when the furthest path to a diagonal ends with an added line, false when it ends with a removed one. */
  comesFromAbove(diagonal: number, edits: number) {
    if (diagonal === -edits) return true
    if (diagonal === edits) return false
    return this.get(diagonal - 1) < this.get(diagonal + 1)
  }
}

/** Follows the path back from its end, x and y, and collects the equal lines on it. */
function followBack(history: FurthestX[], x: number, y: number): Match[] {
  const matches: Match[] = []
  for (let edits = history.length - 1; edits > 0; edits--) {
    const furthestX = history[edits]!
    const diagonal = x - y
    const previousDiagonal = furthestX.comesFromAbove(diagonal, edits) ? diagonal + 1 : diagonal - 1
    const previousX = furthestX.get(previousDiagonal)
    const previousY = previousX - previousDiagonal

    // The edit itself adds one to x or to y.
    const length = Math.min(x - previousX, y - previousY)
    if (length > 0) matches.push({ aStart: x - length, bStart: y - length, length })
    x = previousX
    y = previousY
  }
  // Without edits, everything before is equal.
  if (x > 0) matches.push({ aStart: 0, bStart: 0, length: x })
  return matches.reverse()
}
