import { strFromU8, unzipSync } from 'fflate'

/** Throws when a part isn't well-formed XML, which Word reports as damaged. */
export function checkXml(wordFile: Uint8Array) {
  for (const [name, part] of Object.entries(unzipSync(wordFile))) {
    if (/\.(xml|rels)$/.test(name)) checkPart(name, strFromU8(part))
  }
}

const TAG = /<\?.*?\?>|<!--.*?-->|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/gs

function checkPart(name: string, xml: string) {
  const open: string[] = []
  for (const [, isEnd, element, , isEmpty] of xml.matchAll(TAG)) {
    if (!element || isEmpty) continue
    if (!isEnd) open.push(element)
    else if (open.pop() !== element) throw new Error(`${name}: </${element}> closes something else`)
  }
  if (open.length > 0) throw new Error(`${name}: ${open.join(', ')} isn't closed`)
  const rest = xml.replace(TAG, '')
  if (rest.includes('<') || /&(?!(amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/i.test(xml)) {
    throw new Error(`${name}: a character isn't escaped`)
  }
  if (/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(xml)) throw new Error(`${name}: has a character XML can't have`)
}
