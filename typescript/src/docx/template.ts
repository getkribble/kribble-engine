// A template is an ordinary Word document with fields such as {{Title}} and {{Content}}.

import { readdir, readFile } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { PROGRAM_FOLDER } from '../program-folder.ts'
import { CONTENT_FIELD, CONTENTS_FIELD, getFieldNames, isSameName, TITLE_FIELD } from './template-fields.ts'
import { PARTS, WordFile } from './word-file.ts'

const BUILT_IN_TEMPLATE_FOLDER = join(PROGRAM_FOLDER, 'assets/word-template')

export async function readBuiltInTemplate() {
  const entries = await readdir(BUILT_IN_TEMPLATE_FOLDER, { recursive: true, withFileTypes: true })
  const files = entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name))
  const parts = files.sort().map(async (file): Promise<[string, Uint8Array]> => {
    const name = file.slice(BUILT_IN_TEMPLATE_FOLDER.length + 1).replaceAll(sep, '/')
    return [name, await readFile(file)]
  })
  return WordFile.create(await Promise.all(parts))
}

/** These always have a value. */
const AUTOMATIC_FIELDS = [
  TITLE_FIELD,
  'Description',
  CONTENT_FIELD,
  CONTENTS_FIELD,
  'Version',
  'Date',
  'Changed',
  'Author',
]

/**
 * Checks a template, and lists the fields that need a value from the user or the page's settings, in their order in the
 * template.
 */
export function getTemplateFields(template: Uint8Array) {
  const file = WordFile.read(template)
  const names: string[] = []
  for (const part of [PARTS.document, ...file.getHeadersAndFooters()]) {
    for (const name of getFieldNames(file.getText(part))) {
      const isKnown = [...AUTOMATIC_FIELDS, ...names].some((other) => isSameName(other, name))
      if (!isKnown) names.push(name)
    }
  }
  return names
}
