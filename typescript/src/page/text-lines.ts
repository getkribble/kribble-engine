export function findLineStart(text: string, offset: number) {
  return offset <= 0 ? 0 : text.lastIndexOf('\n', offset - 1) + 1
}

/** The position before the line ending. */
export function findLineEnd(text: string, offset: number) {
  const lineBreak = text.indexOf('\n', offset)
  const end = lineBreak < 0 ? text.length : lineBreak
  return end > offset && text[end - 1] === '\r' ? end - 1 : end
}

/** Beyond the text when there is no next line. */
export function findNextLine(text: string, offset: number) {
  const lineBreak = text.indexOf('\n', offset)
  return (lineBreak < 0 ? text.length : lineBreak) + 1
}

/** Finds the lines of offsets, counted from 1. */
export class LineNumbers {
  private readonly starts = [0]

  constructor(text: string) {
    for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) this.starts.push(at + 1)
  }

  at(offset: number) {
    let low = 0
    let high = this.starts.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (this.starts[middle]! <= offset) low = middle + 1
      else high = middle
    }
    return low
  }
}
