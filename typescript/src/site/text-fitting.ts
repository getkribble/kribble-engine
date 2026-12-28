// Breaks and cuts text for social cards, because SVG has no line breaking.

/** In pixels. */
export type Measure = (text: string) => number

/** The widths of the characters 32 to 126 at 100 pixels, for each font. */
const INTER_WIDTHS = [
  25, 22, 40, 60, 61, 84, 61, 25, 30, 30, 47, 63, 22, 43, 22, 33, 61, 36, 56, 60, 62, 58, 58, 52, 58, 58, 22, 22, 63,
  63, 63, 52, 97, 65, 64, 72, 69, 58, 55, 73, 71, 23, 53, 63, 54, 86, 71, 75, 61, 75, 63, 61, 61, 70, 65, 95, 65, 64,
  61, 30, 33, 30, 44, 45, 24, 52, 57, 52, 57, 54, 31, 57, 55, 21, 21, 51, 21, 84, 55, 55, 57, 57, 32, 47, 31, 55, 51,
  75, 51, 51, 48, 38, 30, 38, 63,
]
const INTER_SEMIBOLD_WIDTHS = [
  23, 24, 45, 62, 64, 91, 63, 27, 32, 32, 51, 65, 24, 44, 24, 35, 64, 38, 59, 61, 64, 59, 61, 54, 60, 61, 24, 24, 65,
  65, 65, 55, 100, 69, 64, 72, 70, 60, 57, 73, 71, 25, 55, 67, 55, 88, 72, 75, 63, 75, 64, 64, 63, 70, 69, 98, 68, 67,
  63, 32, 35, 32, 45, 47, 28, 54, 59, 54, 59, 55, 35, 59, 57, 23, 23, 54, 23, 87, 57, 57, 59, 59, 36, 50, 35, 57, 54,
  80, 53, 54, 51, 42, 33, 42, 65,
]
/** In semibold. */
const FRAUNCES_WIDTHS = [
  22, 32, 37, 66, 60, 78, 98, 18, 36, 36, 62, 56, 28, 41, 27, 50, 68, 47, 62, 56, 63, 59, 62, 53, 62, 62, 27, 29, 52,
  56, 52, 53, 92, 74, 71, 70, 80, 66, 61, 77, 85, 41, 51, 79, 63, 93, 77, 80, 70, 80, 75, 61, 70, 75, 72, 106, 73, 69,
  64, 35, 50, 35, 48, 49, 25, 56, 61, 52, 62, 53, 40, 58, 64, 32, 32, 62, 32, 96, 64, 60, 62, 61, 48, 49, 39, 63, 56,
  84, 55, 57, 49, 40, 28, 40, 64,
]
const FIRST_CHARACTER = 32
/** For dots, dashes and other scripts. None is wider. */
const OTHER_WIDTH = 100
const ACCENTS = /\p{M}/gu

/** The widths are of Inter in browsers, which is narrower than the font file used for the pictures. */
const FILE_WIDTH_SHARE = 1.1

export function measureInter(fontSize: number, isSemibold: boolean): Measure {
  const measure = createMeasure(isSemibold ? INTER_SEMIBOLD_WIDTHS : INTER_WIDTHS, fontSize)
  return (text) => measure(text) * FILE_WIDTH_SHARE
}

export function measureFraunces(fontSize: number): Measure {
  return createMeasure(FRAUNCES_WIDTHS, fontSize)
}

function createMeasure(characterWidths: number[], fontSize: number): Measure {
  return (text) => {
    const widths = Array.from(removeAccents(text), (character) => {
      return characterWidths[character.codePointAt(0)! - FIRST_CHARACTER] ?? OTHER_WIDTH
    })
    return (widths.reduce((sum, width) => sum + width, 0) * fontSize) / 100
  }
}

function removeAccents(text: string) {
  return text.normalize('NFD').replace(ACCENTS, '')
}

/** Breaks a text at its spaces. A word that is too wide gets its own line. */
export function wrapText(text: string, maxWidth: number, measure: Measure) {
  const lines: string[] = []
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = `${lines.at(-1)} ${word}`
    if (lines.length > 0 && measure(longer) <= maxWidth) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines
}

/** Marks where text was cut. */
export function fitLines(lines: string[], maxLines: number, maxWidth: number, measure: Measure) {
  const last = lines.slice(maxLines - 1).join(' ')
  const fitting = lines.length > maxLines ? [...lines.slice(0, maxLines - 1), last] : lines
  return fitting.map((line) => shortenText(line, maxWidth, measure))
}

export function shortenText(text: string, maxWidth: number, measure: Measure) {
  const characters = Array.from(text)
  let shortened = text
  while (characters.length > 0) {
    if (measure(shortened) <= maxWidth) return shortened
    characters.pop()
    shortened = characters.join('').replace(/[ ,.;:]+$/, '') + '…'
  }
  return ''
}
