// Word's XML is changed as text, so that unknown elements stay as they are.

import { decodeEntity } from '../page/markdown-parser/entities.ts'

export const WORD_NAMESPACE = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
export const RELATION_NAMESPACE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

export function decodeXml(xml: string) {
  return xml.replace(/&[^&;\s]+;/g, (code) => decodeEntity(code) ?? code)
}

/** `element` can have more text after it. Returns '' when missing. */
export function getAttribute(element: string, name: string) {
  const [tag] = element.split('>', 1)
  for (const [, attribute, doubleQuoted, singleQuoted] of tag!.matchAll(/([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    if (attribute === name) return decodeXml(doubleQuoted ?? singleQuoted!)
  }
  return ''
}

/** Inserts before the last `mark`. */
export function insertBefore(text: string, mark: string, added: string) {
  const position = text.lastIndexOf(mark)
  return position < 0 ? text : text.slice(0, position) + added + text.slice(position)
}
