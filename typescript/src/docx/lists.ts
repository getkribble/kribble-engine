// A list in Word has a definition, its w:num, which refers to the formats of its levels, a w:abstractNum. Kribble adds
// one for bullets and one for numbers. All bullet lists share a definition. Each numbered list has its own, so that its
// numbers restart.

import type { PrintList } from '../page/print.ts'
import { INDENT_WIDTH } from './paragraph.ts'
import { PARTS, type WordFile } from './word-file.ts'
import { WORD_NAMESPACE } from './word-xml.ts'

/** As many as Word has. */
const LEVEL_COUNT = 9
const BULLETS = ['•', '–', '▪']
const NUMBER_FORMATS = ['decimal', 'lowerLetter', 'lowerRoman']

const EMPTY_NUMBERING =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering xmlns:w="${WORD_NAMESPACE}"></w:numbering>`
const NUMBERING_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml'

export class ListDefinitions {
  private readonly bulletListId: number
  private readonly bulletLookId: number
  private readonly numberLookId: number
  private isUsed = false
  private readonly numberedListIds = new Map<PrintList, number>()
  private readonly numberedLists: string[] = []

  constructor(private readonly file: WordFile) {
    const numbering = file.getText(PARTS.numbering)
    this.bulletListId = findHighestId(/w:numId="(\d+)"/g, numbering) + 1
    this.bulletLookId = findHighestId(/w:abstractNumId="(\d+)"/g, numbering) + 1
    this.numberLookId = this.bulletLookId + 1
  }

  renderItemNumbering(list: PrintList, itemLevel: number) {
    this.isUsed = true
    const level = Math.min(itemLevel, LEVEL_COUNT - 1)
    const id = list.isOrdered ? this.getNumberedListId(list, level) : this.bulletListId
    return `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`
  }

  private getNumberedListId(list: PrintList, level: number) {
    const knownId = this.numberedListIds.get(list)
    if (knownId !== undefined) return knownId
    const id = this.bulletListId + 1 + this.numberedListIds.size
    this.numberedListIds.set(list, id)
    this.numberedLists.push(
      `<w:num w:numId="${id}"><w:abstractNumId w:val="${this.numberLookId}"/>` +
        `<w:lvlOverride w:ilvl="${level}"><w:startOverride w:val="${list.start}"/></w:lvlOverride></w:num>`,
    )
    return id
  }

  write() {
    if (!this.isUsed) return
    if (!this.file.has(PARTS.numbering)) {
      this.file.setPart(PARTS.numbering, EMPTY_NUMBERING)
      this.file.declarePart(PARTS.numbering, NUMBERING_TYPE)
      this.file.addRelationship('numbering', 'numbering.xml')
    }

    const looks =
      renderLook(this.bulletLookId, (level) => ({ format: 'bullet', text: BULLETS[level % BULLETS.length]! })) +
      renderLook(this.numberLookId, (level) => ({
        format: NUMBER_FORMATS[level % NUMBER_FORMATS.length]!,
        text: `%${level + 1}.`, // Word inserts the item's number
      }))
    const bulletList =
      `<w:num w:numId="${this.bulletListId}"><w:abstractNumId w:val="${this.bulletLookId}"/></w:num>`
    const numbering = this.file.getText(PARTS.numbering)
    // Word requires w:abstractNum before w:num, and both before other elements.
    const end = numbering.search(/<w:numIdMacAtCleanup\b[^>]*\/>|<\/w:numbering>/)
    const firstDefinition = numbering.search(/<w:num\s/)
    const looksEnd = firstDefinition < 0 ? end : firstDefinition
    this.file.setPart(
      PARTS.numbering,
      numbering.slice(0, looksEnd) +
        looks +
        numbering.slice(looksEnd, end) +
        bulletList +
        this.numberedLists.join('') +
        numbering.slice(end),
    )
  }
}

function findHighestId(idAttribute: RegExp, xml: string) {
  return Math.max(0, ...Array.from(xml.matchAll(idAttribute), ([, id]) => Number(id)))
}

function renderLook(id: number, getLevel: (level: number) => { format: string; text: string }) {
  const levels = Array.from({ length: LEVEL_COUNT }, (_, level) => {
    const { format, text } = getLevel(level)
    const left = (level + 1) * INDENT_WIDTH
    return (
      `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/>` +
      `<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="${INDENT_WIDTH}"/></w:pPr></w:lvl>`
    )
  })
  const kind = '<w:multiLevelType w:val="hybridMultilevel"/>'
  return `<w:abstractNum w:abstractNumId="${id}">${kind}${levels.join('')}</w:abstractNum>`
}
