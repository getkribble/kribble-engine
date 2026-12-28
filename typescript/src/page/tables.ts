import { type Alignment, type Paragraph, type Range, walk } from './markdown.ts'
import type { Page } from './page.ts'
import { getMarkdown } from './page.ts'
import { findLineEnd, findLineStart, findNextLine } from './text-lines.ts'

const DASHES = /^[\s>]*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/

/** For aligning the columns of a table in a text editor. */
export interface TableLayout {
  alignments: Alignment[]
  /** Starts with the header and the line with the dashes. Rows can have more or fewer cells than columns. */
  rows: Range[][]
}

export function getTableLayouts(page: Page): TableLayout[] {
  const tables = getMarkdown(page).flatMap(({ node }) => [...walk(node)].filter((inner) => inner.type === 'table'))
  return tables.map((table) => ({ alignments: table.alignments, rows: getRows(page.source, table) }))
}

/** Includes the line with the dashes. */
export function getRows(source: string, table: Range) {
  const rows: Range[][] = []
  for (let lineStart = table.from; lineStart < table.to;) {
    const lineEnd = Math.min(findLineEnd(source, lineStart), table.to)
    rows.push(splitCells(source, lineStart, lineEnd))
    lineStart = findNextLine(source, lineEnd)
  }
  return rows
}

/**
 * Splits a row at its pipes. A cell includes the spaces around its text. A pipe at the start or the end is optional,
 * and is left out with anything before it, such as the > of a quote.
 */
export function splitCells(source: string, from: number, to: number) {
  while (from < to && ' \t>'.includes(source[from]!)) from++
  while (to > from && ' \t\r'.includes(source[to - 1]!)) to--
  if (source[from] === '|' && from < to) from++

  const cells: Range[] = []
  let cellStart = from
  for (let i = from; i < to; i++) {
    if (source[i] === '\\') {
      i++ // the next character is text, even a pipe
    } else if (source[i] === '|') {
      cells.push({ from: cellStart, to: i })
      cellStart = i + 1
    }
  }
  if (cellStart < to) cells.push({ from: cellStart, to })
  return cells
}

/**
 * Finds a table in a paragraph. It parses as text while its header and the line with the dashes have different numbers
 * of cells, such as while a column is being added.
 */
export function findUnfinishedTable(source: string, paragraph: Paragraph): Range | undefined {
  for (let lineStart = findLineStart(source, paragraph.from); lineStart < paragraph.to;) {
    const lineEnd = findLineEnd(source, lineStart)
    const nextLine = source.slice(lineEnd + 1, findLineEnd(source, lineEnd + 1))
    const hasCells = source.slice(lineStart, lineEnd).includes('|') && splitCells(source, lineStart, lineEnd).length > 0
    if (hasCells && lineEnd < paragraph.to && isDashesLine(nextLine)) return { from: lineStart, to: paragraph.to }
    lineStart = findNextLine(source, lineEnd)
  }
  return undefined
}

/** The line below the header of a table, such as | --- | :-: |. */
export function isDashesLine(line: string) {
  return line.includes('|') && DASHES.test(line)
}

/** `dashes` is the text below a column's header, such as :-: when centred. */
export function readAlignment(dashes: string): Alignment {
  const text = dashes.trim()
  const startsWithColon = text.startsWith(':')
  if (text.endsWith(':')) return startsWithColon ? 'center' : 'right'
  return startsWithColon ? 'left' : ''
}
