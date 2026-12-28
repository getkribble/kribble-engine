// A field is written as {{Name}} in the template. Word often splits it into several text elements, for spelling marks
// or after an edit, so fields are searched in the text of the whole paragraph.

import { escapeXml } from '../escape-xml.ts'
import { decodeXml } from './word-xml.ts'

export const TITLE_FIELD = 'Title'
export const CONTENT_FIELD = 'Content'
/** The table of contents. */
export const CONTENTS_FIELD = 'Contents'

const TEXT_ELEMENT = /<w:t(?:\s(?:[^<>]*[^/<>])?)?>([^<]*)<\/w:t>/
/** The start or the end of a paragraph, or a text element. */
const PARAGRAPH_PART = new RegExp(`<w:p(?:\\s[^<>]*?)?/?>|</w:p>|${TEXT_ELEMENT.source}`, 'gs')

interface TextPiece {
  start: number
  text: string
}

interface Field {
  name: string
  /** In the paragraph's text. */
  from: number
  to: number
}

/** Returns the pieces of each paragraph's text. Paragraphs in a text box are separate from the one around them. */
function findParagraphs(xml: string): TextPiece[][] {
  const closed: TextPiece[][] = []
  const open: TextPiece[][] = [[]] // the innermost one is last; the first is for text outside any
  for (const { 0: found, 1: content, index } of xml.matchAll(PARAGRAPH_PART)) {
    if (content !== undefined) open.at(-1)!.push({ start: index, text: decodeXml(content) })
    else if (found !== '</w:p>' && !found.endsWith('/>')) open.push([])
    else if (found === '</w:p>' && open.length > 1) closed.push(open.pop()!)
  }
  return [...closed, ...open]
}

function joinPieces(pieces: TextPiece[]) {
  return pieces.map((piece) => piece.text).join('')
}

function findFields(text: string): Field[] {
  return Array.from(text.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g), ({ 0: found, 1: name, index }) => {
    return { name: name!, from: index, to: index + found.length }
  })
}

export function getFieldNames(xml: string) {
  return findParagraphs(xml).flatMap((pieces) => findFields(joinPieces(pieces)).map((field) => field.name))
}

export function hasField(xml: string, name: string) {
  return getFieldNames(xml).some((other) => isSameName(other, name))
}

/** Ignores case. */
export function isSameName(a: string, b: string) {
  return normalizeName(a) === normalizeName(b)
}

function normalizeName(name: string) {
  return name.trim().toLowerCase()
}

export class FieldValues {
  private readonly values = new Map<string, string>()

  set(name: string, value: string) {
    this.values.set(normalizeName(name), value.trim().replace(/\s+/g, ' '))
  }

  /**
   * Fills the fields in a part of the template. A field without a value becomes empty. {{Content}} and {{Contents}}
   * stay, because they are filled with more than text.
   */
  fill(xml: string) {
    const changedPieces = findParagraphs(xml).flatMap((pieces) => this.fillParagraph(pieces))
    const newTexts = new Map(changedPieces.map(({ start, text }) => [start, text]))
    return xml.replace(new RegExp(TEXT_ELEMENT, 'gs'), (element: string, _content: string, start: number) => {
      const text = newTexts.get(start)
      return text === undefined ? element : `<w:t xml:space="preserve">${escapeXml(text)}</w:t>`
    })
  }

  /** Returns the pieces that changed. */
  private fillParagraph(pieces: TextPiece[]) {
    const changed = new Set<TextPiece>()
    // From last to first, so that earlier positions stay valid.
    for (const field of findFields(joinPieces(pieces)).reverse()) {
      if (isSameName(field.name, CONTENT_FIELD) || isSameName(field.name, CONTENTS_FIELD)) continue
      const value = this.values.get(normalizeName(field.name)) ?? ''
      for (const piece of replaceField(pieces, field, value)) changed.add(piece)
    }
    return [...changed]
  }
}

/** Returns the pieces that changed. The text goes into the first piece, and gets its formatting. */
function replaceField(pieces: TextPiece[], field: Field, value: string) {
  const changed: TextPiece[] = []
  let pieceStart = 0
  for (const piece of pieces) {
    const { text } = piece
    const from = Math.max(field.from - pieceStart, 0)
    const to = Math.min(field.to - pieceStart, text.length)
    pieceStart += text.length
    if (from >= to) continue
    piece.text = text.slice(0, from) + (changed.length === 0 ? value : '') + text.slice(to)
    changed.push(piece)
  }
  return changed
}

export interface XmlRange {
  start: number
  end: number
}

/**
 * Finds the first paragraph that starts with a field, or that has no other text. Fields outside paragraphs are ignored.
 */
export function findFieldParagraph(xml: string, name: string, { isWholeText }: { isWholeText: boolean }) {
  for (const pieces of findParagraphs(xml)) {
    const text = joinPieces(pieces)
    const [field] = findFields(text)
    if (!field || !isSameName(field.name, name)) continue
    if (isWholeText && text.trim() !== text.slice(field.from, field.to)) continue
    const paragraph = findEnclosingParagraph(xml, pieces[0]!.start)
    if (paragraph) return paragraph
  }
  return undefined
}

/** Finds the paragraph around a position, outside text boxes. A damaged document may have none. */
export function findEnclosingParagraph(xml: string, position: number): XmlRange | undefined {
  const starts = [...xml.slice(0, position).matchAll(/<w:p(?:\s[^<>]*[^/<>])?>/g)]
  const end = xml.indexOf('</w:p>', position)
  if (starts.length === 0 || end < 0) return undefined
  return { start: starts.at(-1)!.index, end: end + '</w:p>'.length }
}
