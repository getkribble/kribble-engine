// Documents use the template's styles, found by name, such as "heading 1" or "Title". Word stores these names in
// English in every language. Styles that the template lacks come from the built-in one, including those that Word
// doesn't know, such as "Page Table".

import { escapeXml } from '../escape-xml.ts'
import { PARTS, type WordFile } from './word-file.ts'
import { getAttribute, insertBefore } from './word-xml.ts'

interface Style {
  id: string
  /** In lowercase. */
  name: string
  xml: string
}

function readStyles(file: WordFile): Style[] {
  const elements = file.getText(PARTS.styles).match(/<w:style\s.*?<\/w:style>/gs) ?? []
  return elements.map((xml) => {
    const name = /<w:name w:val="([^"]*)"/.exec(xml)?.[1] ?? ''
    return { id: getAttribute(xml, 'w:styleId'), name: name.toLowerCase(), xml }
  })
}

export class Styles {
  private readonly idByName: Map<string, string>
  private readonly usedIds: Set<string>
  private readonly builtInStyles: Style[]
  private readonly added: string[] = []

  constructor(file: WordFile, builtInTemplate: WordFile) {
    const styles = readStyles(file)
    this.idByName = new Map(styles.map(({ id, name }) => [name, id]))
    this.usedIds = new Set(styles.map(({ id }) => id))
    this.builtInStyles = readStyles(builtInTemplate)
  }

  /** Returns the id, escaped for an attribute. Adds the style when the template lacks it. */
  getId(name: string): string {
    const knownId = this.idByName.get(name.toLowerCase())
    if (knownId !== undefined) return escapeXml(knownId)
    const builtIn = this.builtInStyles.find((style) => style.name === name.toLowerCase())
    return builtIn ? escapeXml(this.add(builtIn)) : ''
  }

  private add(style: Style) {
    let { id } = style
    while (this.usedIds.has(id)) id += 'x'
    // Set before looking up the referenced styles, because they may refer back to it.
    this.idByName.set(style.name, id)
    this.usedIds.add(id)

    const xml = style.xml
      .replace(/w:styleId="[^"]*"/, `w:styleId="${id}"`)
      .replace(' w:default="1"', '')
      .replace(/<w:(basedOn|next|link) w:val="([^"]*)"\/>/g, (_, kind: string, builtInId: string) => {
        const other = this.builtInStyles.find((style) => style.id === builtInId)
        return `<w:${kind} w:val="${this.getId(other?.name ?? '')}"/>`
      })
    this.added.push(xml)
    return id
  }

  writeAdded(file: WordFile) {
    file.setPart(PARTS.styles, insertBefore(file.getText(PARTS.styles), '</w:styles>', this.added.join('')))
  }
}
