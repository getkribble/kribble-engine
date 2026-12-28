import type { PrintBlock, TextRun } from '../page/print.ts'

export interface BookmarkedHeading {
  level: number
  text: string
  /** The name of the bookmark around it. */
  bookmark: string
}

const BOOKMARK_PREFIX = '_Toc' // as Word's own names
const FIRST_BOOKMARK = 900_000_001 // far from those of the template

/** Gives each heading a bookmark, for the table of contents and for links. */
export class Headings {
  readonly all: BookmarkedHeading[] = []
  private readonly bookmarkById = new Map<string, string>()

  constructor(blocks: PrintBlock[]) {
    this.collect(blocks)
  }

  private collect(blocks: PrintBlock[]) {
    for (const block of blocks) {
      if (block.type === 'box') this.collect(block.content)
      if (block.type !== 'heading' && block.type !== 'block-title') continue
      const bookmark = BOOKMARK_PREFIX + (FIRST_BOOKMARK + this.bookmarkById.size)
      this.bookmarkById.set(block.id, bookmark)
      if (block.type === 'heading') this.all.push({ level: block.level, text: joinRuns(block.runs), bookmark })
    }
  }

  getBookmark(id: string) {
    return this.bookmarkById.get(id)
  }

  /** `xml` is the heading's text. */
  addBookmark(id: string, xml: string) {
    const bookmark = this.bookmarkById.get(id)!
    const number = bookmark.slice(BOOKMARK_PREFIX.length)
    return `<w:bookmarkStart w:id="${number}" w:name="${bookmark}"/>${xml}<w:bookmarkEnd w:id="${number}"/>`
  }
}

export function joinRuns(runs: TextRun[]) {
  const texts = runs.map((run) => (typeof run === 'object' && 'text' in run ? run.text : ''))
  return texts.join('').trim()
}
