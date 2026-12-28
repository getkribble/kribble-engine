import { escapeXml } from '../escape-xml.ts'
import type { Styles } from './styles.ts'

/** Word measures text in twips, twentieths of a point. */
export const TWIPS_PER_INCH = 1440
/** In twips. */
export const INDENT_WIDTH = 400

/** A low empty paragraph. Without one after a table or a bordered paragraph, Word joins it with the next one. */
export const SPACER =
  '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="160" w:lineRule="exact"/></w:pPr></w:p>'

/** Missing values come from the style. All lengths are in twips. */
export interface ParagraphFormat {
  style?: string
  left?: number
  /** How far the first line starts before the others. */
  hanging?: number
  /** The XML of a list item's numbering. */
  numbering?: string
  alignment?: string
  staysWithNext?: boolean
  /** Where a page number ends, after dots. */
  pageNumberTab?: number
}

/** `content` is XML. */
export function renderParagraph(format: ParagraphFormat, content: string, styles: Styles) {
  const properties = renderProperties(format, styles)
  return `<w:p>${properties && `<w:pPr>${properties}</w:pPr>`}${content}</w:p>`
}

/** Word requires this order. */
function renderProperties(format: ParagraphFormat, styles: Styles) {
  const { style, left, hanging, numbering, alignment, staysWithNext, pageNumberTab } = format
  return [
    style && `<w:pStyle w:val="${styles.getId(style)}"/>`,
    staysWithNext && '<w:keepNext/>',
    numbering,
    pageNumberTab && `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${pageNumberTab}"/></w:tabs>`,
    left && `<w:ind w:left="${left}"${hanging ? ` w:hanging="${hanging}"` : ''}/>`,
    alignment && `<w:jc w:val="${alignment}"/>`,
  ]
    .filter(Boolean)
    .join('')
}

export function renderText(text: string) {
  return `<w:t xml:space="preserve">${escapeXml(text)}</w:t>`
}

/** `properties` is the XML of the run properties, or empty. */
export function renderRun(properties: string, text: string) {
  return `<w:r>${properties && `<w:rPr>${properties}</w:rPr>`}${renderText(text)}</w:r>`
}
