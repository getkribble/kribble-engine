// A table of contents in Word is a field: a begin mark, an instruction such as TOC \o "1-3", a separator, the current
// content, and an end mark. Fields can be nested. The page numbers are fields too, filled in by the program that lays
// out the pages.

import { escapeXml } from '../escape-xml.ts'
import type { ContentWriter } from './content.ts'
import { renderParagraph, renderRun } from './paragraph.ts'
import { CONTENTS_FIELD, findEnclosingParagraph, findFieldParagraph, type XmlRange } from './template-fields.ts'
import { decodeXml } from './word-xml.ts'

const BEGIN_TYPE = 'w:fldCharType="begin"'
const END_TYPE = 'w:fldCharType="end"'
const FIELD_END = `<w:r><w:fldChar ${END_TYPE}/></w:r>`
const DEFAULT_INSTRUCTION = String.raw`TOC \o "1-3" \h \z \u`

function renderFieldStart(instruction: string) {
  return (
    `<w:r><w:fldChar ${BEGIN_TYPE}/></w:r>` +
    `<w:r><w:instrText xml:space="preserve"> ${escapeXml(instruction)} </w:instrText></w:r>` +
    '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
  )
}

interface TocPosition extends XmlRange {
  instruction: string
}

/**
 * Puts the page's headings in place of {{Contents}} or a table of contents that Word made. Undefined when there is
 * none.
 */
export function fillTableOfContents(xml: string, writer: ContentWriter) {
  const paragraph = findFieldParagraph(xml, CONTENTS_FIELD, { isWholeText: false })
  const position = paragraph ? { ...paragraph, instruction: DEFAULT_INSTRUCTION } : findWordToc(xml)
  if (!position) return undefined
  return xml.slice(0, position.start) + renderTableOfContents(position.instruction, writer) + xml.slice(position.end)
}

function findWordToc(xml: string): TocPosition | undefined {
  const openFields: number[] = [] // start positions, the innermost one last
  let toc: { start: number; depth: number; instruction: string } | undefined
  const parts = xml.matchAll(/w:fldCharType="(begin|end)"|<w:instrText\b[^>]*>([^<]*)/g)
  for (const { 1: mark, 2: code = '', index } of parts) {
    if (mark === 'begin') {
      openFields.push(index)
    } else if (mark === 'end') {
      if (openFields.length === 0) return undefined // the template is damaged
      if (openFields.length === toc?.depth) {
        const first = findEnclosingParagraph(xml, toc.start)
        const last = findEnclosingParagraph(xml, index)
        return first && last && { start: first.start, end: last.end, instruction: toc.instruction }
      }
      openFields.pop()
    } else {
      const instruction = decodeXml(code).trim()
      const isToc = instruction.startsWith('TOC') && !instruction.includes('\\c') // with \c it is a list of figures
      if (isToc && openFields.length > 0) {
        toc ??= { start: openFields.at(-1)!, depth: openFields.length, instruction }
      }
    }
  }
  return undefined
}

/** The instruction sets the levels. */
function renderTableOfContents(instruction: string, { headings, styles, textWidth }: ContentWriter) {
  const [, highest = 1, lowest = 3] = /\\o\s+"(\d)-(\d)/.exec(instruction) ?? []
  const shown = headings.all.filter(({ level }) => level >= Number(highest) && level <= Number(lowest))
  let start = renderFieldStart(instruction) // part of the first paragraph
  let xml = ''
  for (const { level, text, bookmark } of shown) {
    const pageNumber = renderFieldStart(`PAGEREF ${bookmark} \\h`) + FIELD_END
    const entry =
      `<w:hyperlink w:anchor="${bookmark}" w:history="1">` +
      `${renderRun('', text)}<w:r><w:tab/></w:r>${pageNumber}</w:hyperlink>`
    xml += renderParagraph({ style: `toc ${level}`, pageNumberTab: textWidth }, start + entry, styles)
    start = ''
  }
  return xml + renderParagraph({}, start + FIELD_END, styles)
}
