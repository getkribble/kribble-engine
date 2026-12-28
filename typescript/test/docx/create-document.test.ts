import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { createWordDocument } from '../../src/docx/create-document.ts'
import { getTemplateFields, readBuiltInTemplate } from '../../src/docx/template.ts'
import { PARTS, WordFile } from '../../src/docx/word-file.ts'
import { WORD_NAMESPACE } from '../../src/docx/word-xml.ts'
import { parsePage } from '../../src/page/page.ts'
import { toPrintDocument } from '../../src/page/print.ts'
import '../sample-blocks.ts'
import { checkXml } from './check-xml.ts'

const TEST_DATA = join(import.meta.dirname, '../testdata')
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><g transform="scale(2)"><rect width="2" height="2"/></g></svg>'

/** The built-in template with another text, and optionally other parts. */
async function createTemplate(body: string, parts: Record<string, string> = {}) {
  const file = await readBuiltInTemplate()
  const document = `<w:document xmlns:w="${WORD_NAMESPACE}"><w:body>${body}<w:sectPr/></w:body></w:document>`
  for (const [name, part] of Object.entries({ [PARTS.document]: document, ...parts })) file.setPart(name, part)
  return file.write()
}

function paragraph(text: string) {
  return `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`
}

async function readPicture(path: string) {
  if (path === 'guides/_assets/x.png') return readFile(join(TEST_DATA, 'dot.png'))
  if (path === 'guides/_assets/x.svg') return Buffer.from(SVG)
  throw new Error('not there')
}

/** Also checks that each part is well-formed XML. */
async function createDocument(source: string, template?: Uint8Array, fields: Record<string, string> = {}) {
  const document = toPrintDocument(parsePage(source), 'guides/a.md')
  const content = await createWordDocument(document, { template, fields, readFile: readPicture })
  checkXml(content)
  return { content, file: WordFile.read(content) }
}

/** The visible text, with | between paragraphs. */
function getVisibleText(file: WordFile) {
  const xml = file.getText(PARTS.document).replaceAll('</w:p>', '|')
  return xml.replace(/<w:instrText[^>]*>[^<]*<\/w:instrText>|<[^>]*>/g, '').replace(/^\|+|\|+$/g, '')
}

function count(text: string, part: string) {
  return text.split(part).length - 1
}

test('finds fields that Word has split', async () => {
  const split =
    '<w:p><w:r><w:t>No. {</w:t></w:r><w:proofErr w:type="spellStart"/><w:r><w:rPr><w:b/></w:rPr><w:t>{docu</w:t></w:r>' +
    '<w:r><w:t>ment NUMBER }} v{{Version}}!</w:t></w:r></w:p>'
  const template = await createTemplate(split + paragraph('{{Content}}') + paragraph('{{Nobody knows}}end'))
  const { file } = await createDocument('Body', template, { 'Document number': 'QP & 12', version: '3' })
  expect(getVisibleText(file)).toBe('No. QP &amp; 12 v3!|a|Body|end')
})

test('fields come from the settings of the page and from the options, which win', async () => {
  const source = '---\ndocument number: QP-1\nowner: Anna\n---\n# Guide\n\nBody'
  const template = await createTemplate(paragraph('{{Title}} {{Document number}} {{Owner}}'))
  const { file } = await createDocument(source, template, { Owner: 'Pál' })
  expect(getVisibleText(file)).toBe('Guide QP-1 Pál|Body')
  expect(file.getText(PARTS.properties)).toContain('<dc:title>Guide</dc:title>')
})

test('lists the fields that need a value', async () => {
  const header = `<w:hdr xmlns:w="x">${paragraph('{{Class}}')}</w:hdr>`
  const body = paragraph('{{Title}} {{Owner}} {{ owner }} {{Date}}') + paragraph('{{Content}}')
  expect(getTemplateFields(await createTemplate(body, { 'word/header1.xml': header }))).toEqual(['Owner', 'Class'])
})

test('what looks like a field on the page stays', async () => {
  const template = await createTemplate(paragraph('{{Title}}') + paragraph('{{Content}}'))
  const { file } = await createDocument('# T\n\n{{Title}} and {{Content}}', template)
  expect(getVisibleText(file)).toBe('T|{{Title}} and {{Content}}')
})

test('a section that ends with {{Content}} ends after the page', async () => {
  const section = '<w:sectPr><w:pgSz w:w="16838" w:h="11906"/></w:sectPr>'
  const place = `<w:p><w:pPr>${section}</w:pPr><w:r><w:t>{{Content}}</w:t></w:r></w:p>`
  const { file } = await createDocument('# T\n\nBody', await createTemplate(place + paragraph('after')))
  const body = file.getText(PARTS.document)
  expect(body.indexOf(section)).toBeGreaterThan(body.indexOf('Body'))
  expect(body.indexOf(section)).toBeLessThan(body.indexOf('after'))
})

const FIELD_BEGIN = '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
const FIELD_END = '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
/** A table of contents over three paragraphs, with a nested field. */
const WORD_TOC =
  `<w:p>${FIELD_BEGIN}<w:r><w:instrText xml:space="preserve"> TOC \\o "1-1" \\h </w:instrText></w:r>` +
  `<w:r><w:t>old</w:t></w:r>${FIELD_BEGIN}<w:r><w:instrText> PAGEREF _x </w:instrText></w:r>${FIELD_END}</w:p>` +
  `${paragraph('older')}<w:p>${FIELD_END}</w:p>`

test.each([
  ['a field', paragraph('{{contents}}'), 'One|Deep|Two|'],
  ["Word's own", WORD_TOC, 'One|Two|'],
])('fills in a table of contents: %s', async (_, place, entries) => {
  const source = '# T\n\n## One\n\n### Deep\n\n:::chapters\n### Tab\nx\n:::\n\n## Two'
  const template = await createTemplate(paragraph('Before') + place + paragraph('{{Content}}'))
  const { file } = await createDocument(source, template)
  expect(getVisibleText(file)).toBe(`Before|${entries}|T|One|Deep|Tab|x|Two`)
  expect(file.getText(PARTS.settings)).toContain('updateFields')
})

test("the template's styles win, and those it lacks build on them", async () => {
  const styles =
    `<w:styles xmlns:w="${WORD_NAMESPACE}">` +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Norml"><w:name w:val="Normal"/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Cmsor1"><w:name w:val="heading 1"/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="PageList"><w:name w:val="Something"/></w:style></w:styles>'
  const body = paragraph('{{Title}}{{Content}}') + paragraph('{{Content}}')
  const { file } = await createDocument(
    '# T\n\n## One\n\n### Two\n\n- a',
    await createTemplate(body, { [PARTS.styles]: styles }),
  )
  for (const id of ['Cmsor1', 'Heading2', 'PageListx']) {
    expect(file.getText(PARTS.document)).toContain(`<w:pStyle w:val="${id}"/>`)
  }
  const allStyles = file.getText(PARTS.styles)
  expect(allStyles).toContain('<w:name w:val="heading 2"/><w:basedOn w:val="Norml"/>')
  expect(count(allStyles, 'w:default="1"')).toBe(1)
})

test('adds lists after those of the template', async () => {
  const { file, content } = await createDocument('# T\n\n- a\n  1. b\n\n3. c\n\n- [ ] d')
  const numbering = file.getText(PARTS.numbering)
  expect(count(numbering, '<w:num ')).toBe(3)
  expect(numbering).toContain('<w:startOverride w:val="3"/>')

  const { file: again } = await createDocument('# T\n\n1. a', content)
  const longer = again.getText(PARTS.numbering)
  expect(count(longer, '<w:num ')).toBe(5)
  // Word requires this order.
  expect(longer.lastIndexOf('<w:abstractNum ')).toBeLessThan(longer.indexOf('<w:num '))
})

test('shows links and pictures, or what stands in for them', async () => {
  const source =
    '# T\n\n## Part\n\n[site](https://example.com/?a=1&b=2) [part](#part) [page](b.md) [bad](https://[x) [odd](https://e.com/[a]|b) ' +
    '[run](javascript:x)\n\n![Dot](_assets/x.png)\n\n![Gone](_assets/no.png)\n\n![Out](../../x.png)\n\n' +
    '![Web](https://example.com/x.png)\n\n```square\n7\n```'
  const { file } = await createDocument(source)
  const relations = file.getText(PARTS.relations)
  expect(count(relations, 'relationships/image')).toBe(2)
  expect(count(relations, 'relationships/hyperlink')).toBe(3)
  expect(relations).toContain('https://e.com/%5Ba%5D%7Cb')
  expect(relations).toContain('a=1&amp;b=2')
  expect(count(file.getText(PARTS.document), 'w:anchor=')).toBe(1)
  expect(getVisibleText(file)).toContain('page bad odd run||[Gone]|Out|Web')
})

test('takes the original of an SVG along', async () => {
  const { file } = await createDocument('![x](_assets/x.svg)')
  expect(file.has('word/media/page1.png')).toBe(true)
  expect(file.getText('word/media/page1.svg')).toContain('scale(2)')
  expect(file.getText(PARTS.contentTypes)).toContain('image/svg+xml')
})

test.each(['{{Content}}', '{{Contents}}'])('a %s outside of paragraphs loses no page', async (field) => {
  const { file } = await createDocument('x', await createTemplate(`<w:r><w:t>${field}</w:t></w:r>`))
  expect(getVisibleText(file)).toContain('x')
})

const OUTSIDE =
  '<Relationships><Relationship Id="a" Type="x/image" Target="https://example.com/x.png" TargetMode="External"/></Relationships>'

test('refuses templates that it cannot fill or that are not safe', async () => {
  const getError = (template: Uint8Array) => () => getTemplateFields(template)
  expect(getError(Buffer.from('hello'))).toThrow("isn't a Word document")
  expect(getError(await createTemplate('', { [PARTS.document]: '<x/>' }))).toThrow('filled in')
  expect(getError(await createTemplate('', { 'word/vbaProject.bin': 'x' }))).toThrow('macros')
  expect(getError(await createTemplate('', { 'word/_rels/header1.xml.rels': OUTSIDE }))).toThrow('external content')
  expect(getError((await createTemplate('')).slice(0, 200))).toThrow('damaged')
  for (const field of ['INCLUDEPICTURE "https://example.com/x.png"', ' includetext "\\\\example.com\\x"', 'DDEAUTO cmd']) {
    const split = `<w:r><w:fldChar w:fldCharType="begin"/><w:instrText>${field.slice(0, 4)}</w:instrText></w:r><w:r><w:instrText>${field.slice(4)}</w:instrText></w:r>`
    expect(getError(await createTemplate(split))).toThrow('field')
    const simple = `<w:fldSimple w:instr="${field.replaceAll('"', '&quot;')}"/>`
    expect(getError(await createTemplate(simple))).toThrow('field')
  }
  const instruction = 'INCLUDEPICTURE "https://example.com/x.png"'
  for (const hidden of [
    `<w:instrText><![CDATA[${instruction}]]></w:instrText>`,
    `<w:instrText>INCLUDE<!-- x -->PICTURE "https://example.com/x.png"</w:instrText>`,
    `<instrText xmlns="${WORD_NAMESPACE}">${instruction}</instrText>`,
    `<w-1:instrText>${instruction}</w-1:instrText>`,
    `<w:instrText>PAGE</w:instrText><w:fldChar w:fldCharType="&#98;egin"/><w:instrText>${instruction}</w:instrText>`,
  ]) {
    expect(getError(await createTemplate(hidden))).toThrow('field')
  }
  const header = `<w:hdr xmlns:w="${WORD_NAMESPACE}"><w:instrText>${instruction}</w:instrText></w:hdr>`
  expect(getError(await createTemplate('', { 'word/more/header9.bin': header }))).toThrow('field')
  expect(getError(await createTemplate('', { 'word/_rels/header1.xml.RELS': OUTSIDE }))).toThrow('external content')
  expect(getError(await createTemplate('', { 'word/VBAPROJECT.BIN': 'x' }))).toThrow('macros')
  const large = await createTemplate('', { 'word/large.xml': ' '.repeat(201 * 1024 * 1024) })
  expect(getError(large)).toThrow('too large')
})

test.each([
  OUTSIDE.replace('</Relationships>', '').replace('/>', '></Relationship ></Relationships>'),
  OUTSIDE.replaceAll('Relationship', 'r:Relationship'),
  OUTSIDE.replace('Id="a"', 'Id="a>"'),
  Buffer.from('\ufeff' + OUTSIDE, 'utf16le').toString('latin1'),
])('refuses an outside picture that is written unusually: %j', async (relationships) => {
  const template = await createTemplate('', { 'word/_rels/header1.xml.rels': relationships })
  expect(() => getTemplateFields(template)).toThrow('unusual')
})

test('reads a damaged template quickly', async () => {
  const start = performance.now()
  getTemplateFields(await createTemplate('<w:t>'.repeat(200_000) + '<w:p '.repeat(200_000)))
  expect(performance.now() - start).toBeLessThan(2000)
})

test("doesn't say where the template's own template was", async () => {
  const attached = OUTSIDE.replace('x/image', 'x/attachedTemplate').replace(/https:[^"]*/, 'file:///C:/someone/t.dotx')
  const parts = { 'word/_rels/settings.xml.rels': attached }
  const { file } = await createDocument('x', await createTemplate(paragraph('{{Content}}'), parts))
  expect(file.getText('word/_rels/settings.xml.rels')).not.toContain('someone')
})

const WIDE_TABLE = `| ${'a |'.repeat(40)}\n|${'-|'.repeat(40)}`
const ODD_PAGES = [
  '', '\0\x01\ufffe', '|a|\n|-|', '> ', ':::chapters\n:::', ':::box\n- x\n:::', '- - - 1. x', '```\n```', '![](x.svg)',
  '> [!NOTE]', '> '.repeat(12) + 'deep', WIDE_TABLE,
]

test.each(ODD_PAGES)('every page becomes a document: %j', async (source) => {
  await createDocument(source)
})

test('the page about the language becomes a document', async () => {
  await createDocument(await readFile(join(import.meta.dirname, '../../../docs/language.md'), 'utf8'))
})
