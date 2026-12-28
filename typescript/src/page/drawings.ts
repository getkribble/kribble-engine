import type { Code, DrawingDefinition, Picture, Theme } from '../blocks/block.ts'
import { findFencedBlock, runBlock } from '../blocks/known-blocks.ts'

const NO_PICTURE: Picture = { svg: '', width: 0, height: 0 }

export function isDrawing(language: string) {
  return findFencedBlock(language)?.kind === 'drawing'
}

/** The picture is empty when the language isn't a drawing. */
export function drawPicture(code: Code, theme: Theme) {
  const definition = findFencedBlock(code.language)
  return definition?.kind === 'drawing' ? drawBothThemes(definition, code)[theme] : NO_PICTURE
}

export function drawBothThemes(definition: DrawingDefinition, code: Code) {
  return runBlock(definition, () => definition.draw(code), () => ({ light: NO_PICTURE, dark: NO_PICTURE }))
}
