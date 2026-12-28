import type { PrintDocument } from '../page/print.ts'
import { ContentWriter } from './content.ts'
import { TWIPS_PER_INCH } from './paragraph.ts'
import { loadPictures, PictureWriter, type ReadFile } from './pictures.ts'
import { Styles } from './styles.ts'
import { fillTableOfContents } from './table-of-contents.ts'
import { readBuiltInTemplate } from './template.ts'
import { CONTENT_FIELD, FieldValues, findFieldParagraph, hasField, TITLE_FIELD } from './template-fields.ts'
import { PARTS, WordFile } from './word-file.ts'
import { getAttribute } from './word-xml.ts'

export interface DocumentOptions {
  /** Default: built-in. */
  template?: Uint8Array
  /** Values for the template's fields, by name. They override the page's settings. */
  fields: Record<string, string>
  readFile: ReadFile
}

export async function createWordDocument(document: PrintDocument, options: DocumentOptions) {
  const builtInTemplate = await readBuiltInTemplate()
  const file = options.template ? WordFile.read(options.template) : await readBuiltInTemplate()
  const fields = collectFieldValues(document, options.fields)
  const body = file.getText(PARTS.document)
  const position = findContentPosition(body)
  const textArea = findTextArea(body.slice(position.end))
  const pictures = new PictureWriter(file, await loadPictures(document.blocks, options.readFile), textArea.height)
  const writer = new ContentWriter(file, document, new Styles(file, builtInTemplate), pictures, textArea.width)

  const title = hasField(body, TITLE_FIELD) ? '' : writer.renderTitle()
  const content = title + writer.renderContent() + position.sectionEnd
  // The page is inserted after the fields are filled, because its text can contain something like a field.
  const before = fields.fill(body.slice(0, position.start))
  const after = fields.fill(body.slice(position.end))
  const beforeWithToc = fillTableOfContents(before, writer)
  const afterWithToc = fillTableOfContents(after, writer)
  file.setPart(PARTS.document, (beforeWithToc ?? before) + content + (afterWithToc ?? after))
  if (beforeWithToc !== undefined || afterWithToc !== undefined) file.updateFieldsOnOpen()

  for (const name of file.getHeadersAndFooters()) file.setPart(name, fields.fill(file.getText(name)))
  writer.styles.writeAdded(file)
  writer.lists.write()
  file.setTitle(document.title)
  return file.write()
}

function collectFieldValues(document: PrintDocument, givenFields: Record<string, string>) {
  const values = new FieldValues()
  for (const [name, value] of Object.entries({ ...document.fields })) values.set(name, value)
  for (const [name, value] of Object.entries(givenFields)) values.set(name, value)
  values.set(TITLE_FIELD, document.title)
  values.set('Description', document.description)
  return values
}

/** The properties of a section are at its end, in its last paragraph. */
const SECTION_PROPERTIES = /<w:sectPr\b.*?<\/w:sectPr>/s

/** Finds the paragraph with {{Content}}, or the end of the document when there is none. */
function findContentPosition(body: string) {
  const paragraph = findFieldParagraph(body, CONTENT_FIELD, { isWholeText: true })
  if (paragraph) {
    // When that paragraph ends a section, the section has to end after the page.
    const section = SECTION_PROPERTIES.exec(body.slice(paragraph.start, paragraph.end))?.[0]
    return { ...paragraph, sectionEnd: section ? `<w:p><w:pPr>${section}</w:pPr></w:p>` : '' }
  }

  // The properties of the last section come after the last paragraph.
  const bodyEnd = body.lastIndexOf('</w:body>')
  const lastSection = body.lastIndexOf('<w:sectPr', bodyEnd)
  const end = lastSection > body.lastIndexOf('</w:p>', bodyEnd) ? lastSection : bodyEnd
  return { start: end, end, sectionEnd: '' }
}

/** In twips. */
const A4 = { width: 11_906, height: 16_838 }
const COMMON_MARGIN = 1134

/**
 * Returns the text area of the paper in twips, from the first section that ends in the rest of the document. Defaults
 * to A4 with common margins.
 */
function findTextArea(restOfBody: string) {
  const [section = ''] = SECTION_PROPERTIES.exec(restOfBody) ?? []
  const [paper = ''] = /<w:pgSz\b[^>]*>/.exec(section) ?? []
  const [margins = ''] = /<w:pgMar\b[^>]*>/.exec(section) ?? []
  const getMargin = (side: string) => getLength(margins, `w:${side}`) ?? COMMON_MARGIN
  const width = (getLength(paper, 'w:w') ?? A4.width) - getMargin('left') - getMargin('right')
  const height = (getLength(paper, 'w:h') ?? A4.height) - getMargin('top') - getMargin('bottom')
  return { width: Math.max(width, TWIPS_PER_INCH), height: Math.max(height, TWIPS_PER_INCH) }
}

function getLength(element: string, attribute: string) {
  const value = getAttribute(element, attribute)
  return /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : undefined
}
