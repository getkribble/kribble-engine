import type { PrintCell } from '../page/print.ts'
import { joinRuns } from './headings.ts'
import { SPACER } from './paragraph.ts'

export interface TableFormat {
  style?: string
  /** In twips. */
  left: number
  columnWidths: number[]
  /** XML. */
  borders?: string
}

/** `rows` are XML. */
export function renderTable({ style, left, columnWidths, borders = '' }: TableFormat, rows: string[]) {
  const columns = columnWidths.map((width) => `<w:gridCol w:w="${width}"/>`).join('')
  // Word requires this order.
  const properties =
    (style ? `<w:tblStyle w:val="${style}"/>` : '') +
    `<w:tblW w:w="${getSum(columnWidths)}" w:type="dxa"/>` +
    `<w:tblInd w:w="${left}" w:type="dxa"/>` +
    borders +
    '<w:tblLayout w:type="fixed"/>' +
    '<w:tblLook w:val="0420" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/>'
  return `<w:tbl><w:tblPr>${properties}</w:tblPr><w:tblGrid>${columns}</w:tblGrid>${rows.join('')}</w:tbl>${SPACER}`
}

/** `paragraphs` are XML. */
export function renderCell(width: number, paragraphs: string, moreProperties = '') {
  return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${moreProperties}</w:tcPr>${paragraphs}</w:tc>`
}

/**
 * Divides the width by the amount of text in the columns. No column gets narrower than its longest word, if there is
 * room for that.
 */
export function divideWidth(rows: PrintCell[][], tableWidth: number) {
  const columns = measureColumns(rows)
  const totalNeeded = getSum(columns.map(({ needed }) => needed))
  const extraWanted = getSum(columns.map(({ wanted }) => wanted)) - totalNeeded
  const spare = tableWidth - totalNeeded
  return columns.map(({ wanted, needed }) => {
    // The longest words don't fit, so they set the proportions.
    if (spare < 0) return Math.trunc((needed * tableWidth) / totalNeeded)
    if (extraWanted <= 0) return Math.trunc(tableWidth / columns.length)
    return Math.trunc(needed + (spare * (wanted - needed)) / extraWanted)
  })
}

const MAX_TEXT_LENGTH = 60
const MAX_WORD_LENGTH = 25

/**
 * Estimates the width of the longest text and the longest word of each column, in twips. Very long ones count for less.
 */
function measureColumns(rows: PrintCell[][]) {
  const columnCount = Math.max(0, ...rows.map((row) => row.length))
  return Array.from({ length: columnCount }, (_, column) => {
    const texts = rows.filter((row) => column < row.length).map((row) => joinRuns(row[column]!.runs))
    const words = texts.flatMap((text) => text.split(/\s+/)).filter(Boolean)
    return {
      wanted: Math.max(0, ...texts.map((text) => estimateCellWidth(text, MAX_TEXT_LENGTH))),
      needed: Math.max(0, ...words.map((word) => estimateCellWidth(word, MAX_WORD_LENGTH))),
    }
  })
}

const CHARACTER_WIDTH = 115
const CELL_PADDING = 240

function estimateCellWidth(text: string, maxLength: number) {
  return Math.min(Array.from(text).length, maxLength) * CHARACTER_WIDTH + CELL_PADDING
}

function getSum(numbers: number[]) {
  return numbers.reduce((sum, number) => sum + number, 0)
}
