import { lowerEachLetter } from '../lower-case.ts'
import type { Heading } from './markdown.ts'
import { getPlainText } from './plain-text.ts'

/** Creates the same heading ids as GitHub. Call it once per heading, in their order. */
export class HeadingIds {
  private readonly timesUsed = new Map<string, number>()

  next(heading: Heading) {
    const letters = lowerEachLetter(getPlainText(heading)).replace(/[^\p{L}\p{Nd}\-_ ]/gu, '')
    const id = letters.replaceAll(' ', '-') || 'section'
    const timesUsed = this.timesUsed.get(id) ?? 0
    this.timesUsed.set(id, timesUsed + 1)
    return timesUsed > 0 ? `${id}-${timesUsed}` : id
  }
}
