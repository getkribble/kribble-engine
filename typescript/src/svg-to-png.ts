// sharp has native code, so it is only loaded when needed.

import { readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type sharp from 'sharp'
import { PROGRAM_FOLDER } from './program-folder.ts'

export type Sharp = typeof sharp

const FONTS_FOLDER = join(PROGRAM_FOLDER, 'assets/fonts')

let loading: Promise<Sharp> | undefined

/** Resolves after the fonts of the drawings are loaded. */
export function loadSharp() {
  loading ??= startSharp()
  return loading
}

async function startSharp() {
  const sharp = createRequire(join(PROGRAM_FOLDER, 'main.js'))('sharp') as Sharp
  for (const file of await readdir(FONTS_FOLDER)) {
    if (!file.endsWith('.ttf')) continue
    // sharp loads a font when it writes text in it. SVGs can use it afterwards.
    await sharp({ text: { text: 'a', fontfile: join(FONTS_FOLDER, file) } }).raw().toBuffer()
  }
  return sharp
}

export interface PngPicture {
  png: Uint8Array
  /** In CSS pixels. */
  width: number
  height: number
}

/** The longest side, to limit memory. */
const MAX_PIXELS = 12_000

/** Draws an SVG on white. `scale` is the number of PNG pixels per CSS pixel. */
export async function convertSvgToPng(svg: string | Uint8Array, scale: number): Promise<PngPicture> {
  const sharp = await loadSharp()
  const input = Buffer.from(svg as string)
  const { width, height } = await sharp(input).metadata()
  const usedScale = Math.min(scale, MAX_PIXELS / Math.max(width, height))
  const pixelsPerInch = 72 * usedScale // at 72, an SVG pixel is one PNG pixel
  const png = await sharp(input, { density: pixelsPerInch }).flatten({ background: 'white' }).png().toBuffer()
  return { png, width, height }
}
