// A Shiki theme that gives each kind of code a class instead of a colour. page-ui/page.css has the colours, for light
// and dark pages.
//
// Shiki only knows colours, so each class has a number in the form of a colour.

/**
 * The scopes of each class, as the grammars name them. The innermost scope of the code counts, and of its names the
 * longest one in this list.
 */
const SCOPES: Record<string, string[]> = {
  'code-keyword': [
    'keyword',
    'keyword.operator.expression',
    'keyword.operator.new',
    'keyword.operator.word',
    'storage',
    'constant.language',
    'variable.language',
    'support.type.primitive',
  ],
  'code-string': ['string', 'constant.character'],
  'code-comment': ['comment', 'meta.diff.range', 'meta.diff.header'],
  'code-number': ['constant.numeric', 'constant.other.color', 'keyword.other.unit'],
  'code-function': ['entity.name.function', 'support.function'],
  'code-key': [
    'entity.name.tag',
    'entity.name.section',
    'entity.other.attribute-name',
    'support.type.property-name',
    'keyword.other.definition', // in INI files
    'variable.other.key', // in TOML
  ],
  'code-added': ['markup.inserted'],
  'code-removed': ['markup.deleted'],
}

/** No colour, although a longer or an outer name is listed above. */
const PLAIN_SCOPES = [
  'keyword.operator',
  'storage.modifier.import',
  'storage.modifier.package',
  'storage.type.java',
  'storage.type.generic.java',
  // Code inside a string.
  'meta.embedded',
  'meta.template.expression',
]

const PLAIN = '#ffffff'

const CLASSES = Object.keys(SCOPES)

export const CLASS_THEME = {
  name: 'classes',
  fg: PLAIN,
  bg: PLAIN,
  settings: [
    ...Object.values(SCOPES).map((scope, index) => ({ scope, settings: { foreground: toColour(index) } })),
    { scope: PLAIN_SCOPES, settings: { foreground: PLAIN } },
  ],
}

function toColour(classIndex: number) {
  return `#${classIndex.toString(16).padStart(6, '0')}`
}

/** Undefined for plain text. */
export function getColourClass(colour: string | undefined) {
  return colour && CLASSES[Number.parseInt(colour.slice(1), 16)]
}
