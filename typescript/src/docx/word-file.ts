// A Word file is a zip of parts, most of them XML.

import { posix } from 'node:path'
import { unzipSync, zipSync } from 'fflate'
import { escapeXml } from '../escape-xml.ts'
import { decodeXml, getAttribute, insertBefore, RELATION_NAMESPACE, WORD_NAMESPACE } from './word-xml.ts'

export const PARTS = {
  document: 'word/document.xml',
  relations: 'word/_rels/document.xml.rels',
  styles: 'word/styles.xml',
  numbering: 'word/numbering.xml',
  settings: 'word/settings.xml',
  contentTypes: '[Content_Types].xml',
  properties: 'docProps/core.xml',
}

const MAX_UNPACKED_SIZE = 200 * 1024 * 1024

export class WordFile {
  /** By name, in the order of the zip. */
  private readonly parts = new Map<string, Uint8Array | string>()

  /** Reads a document as a template. Throws when it can't be filled or isn't safe to pass on. */
  static read(content: Uint8Array) {
    const file = new WordFile()
    for (const [name, part] of Object.entries(unzip(content))) file.parts.set(name, part)
    file.check()
    file.removeAttachedTemplate()
    // The type of a .dotx file.
    file.replaceText(PARTS.contentTypes, 'wordprocessingml.template.main+xml', 'wordprocessingml.document.main+xml')
    return file
  }

  static create(parts: Iterable<[string, Uint8Array]>) {
    const file = new WordFile()
    for (const [name, part] of parts) file.parts.set(name, part)
    return file
  }

  write() {
    const { [PARTS.contentTypes]: contentTypes, ...others } = Object.fromEntries(
      Array.from(this.parts, ([name, part]) => [name, typeof part === 'string' ? Buffer.from(part) : part]),
    )
    return zipSync({ [PARTS.contentTypes]: contentTypes!, ...others }) // types come first by convention
  }

  has(name: string) {
    return this.parts.has(name)
  }

  /** Returns '' for a missing part. */
  getText(name: string) {
    const part = this.parts.get(name) ?? ''
    if (typeof part === 'string') return part
    const text = decodeUtf8(part)
    this.parts.set(name, text)
    return text
  }

  setPart(name: string, part: Uint8Array | string) {
    this.parts.set(name, part)
  }

  private replaceText(name: string, old: string | RegExp, replacement: string) {
    if (this.has(name)) this.setPart(name, this.getText(name).replace(old, () => replacement))
  }

  getHeadersAndFooters() {
    return [...this.parts.keys()].filter((name) => /^word\/(header|footer)\d*\.xml$/.test(name))
  }

  /** Refuses files that can't be filled, or that would load or run something on the computer that opens them. */
  private check() {
    const body = this.getText(PARTS.document)
    if (!body.includes(WORD_NAMESPACE) || !body.includes('</w:body>')) {
      throw new Error(
        "this isn't a Word document that can be filled in. Save it in Word as a .docx, but not as a Strict one",
      )
    }
    if (!this.has(PARTS.styles) || !this.has(PARTS.relations)) {
      throw new Error('the Word document has no styles. Open it in Word and save it again')
    }
    if ([...this.parts.keys()].some((name) => posix.basename(name).toLowerCase() === 'vbaproject.bin')) {
      throw new Error('the Word document has macros. Save it as a .docx without them')
    }
    if (this.hasFieldWithOutsideContent()) {
      throw new Error('the Word document has a field with external content. Embed the content in the document')
    }
    for (const { element } of this.findExternalRelationships()) {
      if (['hyperlink', 'attachedTemplate'].includes(getRelationshipType(element))) continue
      const target = getAttribute(element, 'Target')
      throw new Error(`the Word document refers to external content: ${target}. Embed it in the document`)
    }
  }

  private findExternalRelationships() {
    const relationParts = [...this.parts.keys()].filter((name) => name.toLowerCase().endsWith('.rels'))
    return relationParts.flatMap((name) => {
      const elements = getRelationships(this.getText(name))
      const external = elements.filter((element) => getAttribute(element, 'TargetMode') === 'External')
      return external.map((element) => ({ name, element }))
    })
  }

  private hasFieldWithOutsideContent() {
    const xmlParts = [...this.parts].filter(([, part]) => isXml(part)).map(([name]) => name)
    return xmlParts.some((name) => FIELD_WITH_OUTSIDE_CONTENT.test(getFieldInstructions(this.getText(name))))
  }

  /** The template's path is a file on the author's computer. */
  private removeAttachedTemplate() {
    for (const { name, element } of this.findExternalRelationships()) {
      if (getRelationshipType(element) !== 'attachedTemplate') continue
      this.replaceText(name, element, '')
      this.replaceText(PARTS.settings, /<w:attachedTemplate\b[^>]*\/>/g, '')
    }
  }

  /**
   * Adds a part that the document refers to, and returns the id of the relationship. `target` starts at the word
   * folder.
   */
  addRelationship(type: string, target: string, moreAttributes = '') {
    const relations = this.getText(PARTS.relations)
    const id = `page${relations.split('<Relationship ').length}`
    const typeAddress = `${RELATION_NAMESPACE}/${type}`
    const element = `<Relationship Id="${id}" Type="${typeAddress}" Target="${escapeXml(target)}"${moreAttributes}/>`
    this.setPart(PARTS.relations, insertBefore(relations, '</Relationships>', element))
    return id
  }

  addExternalLink(address: string) {
    return this.addRelationship('hyperlink', address, ' TargetMode="External"')
  }

  declareExtension(extension: string, contentType: string) {
    const types = this.getText(PARTS.contentTypes)
    if (types.toLowerCase().includes(`extension="${extension}"`)) return
    const element = `<Default Extension="${extension}" ContentType="${contentType}"/>`
    this.setPart(PARTS.contentTypes, insertBefore(types, '</Types>', element))
  }

  declarePart(name: string, contentType: string) {
    const types = this.getText(PARTS.contentTypes)
    if (types.includes(`"/${name}"`)) return
    const element = `<Override PartName="/${name}" ContentType="${contentType}"/>`
    this.setPart(PARTS.contentTypes, insertBefore(types, '</Types>', element))
  }

  setTitle(title: string) {
    if (!this.has(PARTS.properties)) return
    const properties = this.getText(PARTS.properties).replace(/<dc:title>.*?<\/dc:title>|<dc:title\/>/gs, '')
    const element = `<dc:title>${escapeXml(title)}</dc:title>`
    this.setPart(PARTS.properties, insertBefore(properties, '</cp:coreProperties>', element))
  }

  /**
   * Makes Word fill in the page numbers of a table of contents, which depend on the layout. Word asks the user first.
   */
  updateFieldsOnOpen() {
    const settings = this.getText(PARTS.settings)
    if (settings.includes('<w:updateFields')) return
    const later = settings.search(SETTING_AFTER_UPDATE_FIELDS)
    const position = later < 0 ? settings.indexOf('</w:settings>') : later
    if (position < 0) return
    const element = '<w:updateFields w:val="true"/>'
    this.setPart(PARTS.settings, settings.slice(0, position) + element + settings.slice(position))
  }
}

/** The first setting that has to come after updateFields: Word requires the order of the specification. */
const SETTING_AFTER_UPDATE_FIELDS = new RegExp(
  '<(w:(hdrShapeDefaults|footnotePr|endnotePr|compat|docVars|rsids|attachedSchema|themeFontLang|clrSchemeMapping|' +
    'doNotIncludeSubdocsInStats|doNotAutoCompressPictures|forceUpgrade|captions|readModeInkLockDown|smartTagType|' +
    'shapeDefaults|doNotEmbedSmartTags|decimalSymbol|listSeparator)|m:mathPr|sl:schemaLibrary)\\b',
)

/** Names can have any prefix, or none. */
const FIELD_PART =
  /<(?:[^\s<>:/]+:)?fldChar\s|<(?:[^\s<>:/]+:)?instrText(?:\s[^<>]*)?>([^<]*)|[\s:]instr\s*=\s*(?:"([^"]*)"|'([^']*)')/g

const FIELD_WITH_OUTSIDE_CONTENT = /^\s*(?:INCLUDEPICTURE|INCLUDETEXT|INCLUDE|IMPORT|LINK|DDE|DDEAUTO|DATABASE)\b/im

/** The instructions of all fields, each on its own line. Word often splits one into several elements. */
function getFieldInstructions(xml: string) {
  const hasFields = /instrText|fldSimple/.test(xml)
  if (hasFields && xml.includes('<!')) {
    throw new Error('the Word document has unusual fields. Open it in Word and save it again') // in a comment or CDATA
  }
  const pieces = xml.matchAll(FIELD_PART)
  return Array.from(pieces, ([, text, doubleQuoted, singleQuoted]) => {
    return text === undefined ? `\n${decodeXml(doubleQuoted ?? singleQuoted ?? '')}` : decodeXml(text)
  }).join('')
}

/** Refuses XML that this function doesn't read like Word, because an outside address could hide in it. */
function getRelationships(xml: string) {
  const relationship = /<Relationship\s[^<>]*?(?:\/>|><\/Relationship>)/g
  const rest = xml.replace(relationship, '').replace(/^\s*<\?xml[^<>]*\?>/, '').replace(/<\/?Relationships\b[^<>]*>/g, '')
  if (rest.includes('<')) throw new Error('the Word document has unusual relationships. Open it in Word and save it again')
  return xml.match(relationship) ?? []
}

/** By content, because a document can give its parts any name. */
function isXml(part: Uint8Array | string) {
  const start = typeof part === 'string' ? part.slice(0, 100) : Buffer.from(part.subarray(0, 100)).toString('latin1')
  return /^[\s\0\xef\xbb\xbf\xfe\xff]*</.test(start)
}

function decodeUtf8(part: Uint8Array) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(part)
  } catch {
    throw new Error("the Word document isn't in UTF-8. Open it in Word and save it again")
  }
}

function getRelationshipType(element: string) {
  return posix.basename(getAttribute(element, 'Type'))
}

function unzip(content: Uint8Array) {
  let unpackedSize = 0
  try {
    return unzipSync(content, {
      filter({ name, originalSize }) {
        const isFolder = name.endsWith('/')
        if (!isFolder) unpackedSize += originalSize
        return !isFolder && unpackedSize <= MAX_UNPACKED_SIZE
      },
    })
  } catch {
    throw new Error("this isn't a Word document (.docx), or it is damaged")
  } finally {
    if (unpackedSize > MAX_UNPACKED_SIZE) throw new Error('the Word document is too large')
  }
}
