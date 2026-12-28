import { posix } from 'node:path'
import { escapeXml } from '../escape-xml.ts'
import type { PrintBlock, PrintPicture, TextRun } from '../page/print.ts'
import { convertSvgToPng, loadSharp } from '../svg-to-png.ts'
import { renderRun, TWIPS_PER_INCH } from './paragraph.ts'
import type { WordFile } from './word-file.ts'
import { RELATION_NAMESPACE } from './word-xml.ts'

/** Reads a file of the space. */
export type ReadFile = (path: string) => Promise<Uint8Array>

/** A picture in a format for all Word versions. */
interface LoadedPicture {
  data: Uint8Array
  extension: 'png' | 'jpg' | 'gif'
  /** In pixels. */
  width: number
  height: number
  /** The original of an uploaded SVG. */
  svg?: Uint8Array
}

const CONTENT_TYPES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml' }

/** Limits the memory for a small file that unpacks to a huge picture. */
const MAX_PIXELS = 60_000_000
/** Pixels of the PNG for each CSS pixel of a drawing, for printing. */
const SVG_SCALE = 3

/** Loads the pictures of a page. Missing and unreadable ones are left out. */
export async function loadPictures(blocks: PrintBlock[], readFile: ReadFile) {
  const loaded = new Map<PrintPicture, LoadedPicture>()
  const pictures = findPictures(blocks)
  if (pictures.length > 0) await loadSharp() // throws when sharp is missing, which the loop would ignore
  for (const picture of pictures) {
    try {
      loaded.set(picture, await loadPicture(picture, readFile))
    } catch {
      // The description is shown instead.
    }
  }
  return loaded
}

function findPictures(blocks: PrintBlock[]): PrintPicture[] {
  return blocks.flatMap((block) => {
    if (block.type === 'picture') return [block.picture]
    if (block.type === 'box') return findPictures(block.content)
    if (block.type === 'table') return block.rows.flat().flatMap((cell) => findPicturesInRuns(cell.runs))
    return 'runs' in block ? findPicturesInRuns(block.runs) : []
  })
}

function findPicturesInRuns(runs: TextRun[]) {
  return runs.flatMap((run) => (typeof run === 'object' && 'picture' in run ? [run.picture] : []))
}

async function loadPicture(picture: PrintPicture, readFile: ReadFile): Promise<LoadedPicture> {
  if ('svg' in picture) return convertSvg(picture.svg)
  const data = await readFile(picture.path)
  if (picture.path.toLowerCase().endsWith('.svg')) return { ...(await convertSvg(data)), svg: data }

  const sharp = await loadSharp()
  const { format, width, height } = await sharp(data, { limitInputPixels: MAX_PIXELS }).metadata()
  if (format === 'png' || format === 'gif') return { data, extension: format, width, height }
  if (format === 'jpeg') return { data, extension: 'jpg', width, height }
  // Older Word versions can't read webp.
  const png = await sharp(data, { limitInputPixels: MAX_PIXELS }).png().toBuffer()
  return { data: png, extension: 'png', width, height }
}

async function convertSvg(svg: string | Uint8Array): Promise<LoadedPicture> {
  const { png, width, height } = await convertSvgToPng(svg, SVG_SCALE)
  return { data: png, extension: 'png', width, height }
}

/** Word measures pictures in EMU, English Metric Units. */
const EMU_PER_INCH = 914_400
const EMU_PER_TWIP = EMU_PER_INCH / TWIPS_PER_INCH
const EMU_PER_PIXEL = EMU_PER_INCH / 96

/** The part of the text height that a picture may fill. */
const MAX_HEIGHT_SHARE = 0.8
const FIRST_NUMBER = 9001 // far from those of the template

const DRAWING_NAMESPACE = 'http://schemas.openxmlformats.org/drawingml/2006'
const SVG_NAMESPACE = 'http://schemas.microsoft.com/office/drawing/2016/SVG/main'

export class PictureWriter {
  private count = 0

  /** `textHeight` is the height of the text area on the paper, in twips. */
  constructor(
    private readonly file: WordFile,
    private readonly loaded: Map<PrintPicture, LoadedPicture>,
    private readonly textHeight: number,
  ) {}

  /**
   * Shows a picture at its own size, or as large as fits. `maxWidth` is in twips. A picture that can't be shown leaves
   * its description.
   */
  render(picture: PrintPicture, maxWidth: number) {
    const loaded = this.loaded.get(picture)
    if (!loaded) {
      const fileName = 'path' in picture ? posix.basename(picture.path) : ''
      return renderRun('<w:i/>', `[${picture.description || fileName}]`)
    }

    this.count++
    const fileName = `page${this.count}.${loaded.extension}`
    const id = this.addFile(fileName, loaded.data, loaded.extension)
    const svgId = loaded.svg && this.addFile(`page${this.count}.svg`, loaded.svg, 'svg')

    const width = loaded.width * EMU_PER_PIXEL
    const height = loaded.height * EMU_PER_PIXEL
    const maxHeight = this.textHeight * EMU_PER_TWIP * MAX_HEIGHT_SHARE
    const scale = Math.min(1, (maxWidth * EMU_PER_TWIP) / width, maxHeight / height)
    return renderDrawing({
      number: FIRST_NUMBER + this.count - 1,
      fileName,
      description: picture.description,
      blip: renderBlip(id, svgId),
      width: Math.max(Math.trunc(width * scale), 1),
      height: Math.max(Math.trunc(height * scale), 1),
    })
  }

  /** Returns the id of the relationship. */
  private addFile(fileName: string, data: Uint8Array, extension: keyof typeof CONTENT_TYPES) {
    this.file.setPart(`word/media/${fileName}`, data)
    this.file.declareExtension(extension, CONTENT_TYPES[extension])
    return this.file.addRelationship('image', `media/${fileName}`)
  }
}

/** Word's reference to the file of a picture. Word shows the SVG since 2016, and older versions the other file. */
function renderBlip(id: string, svgId: string | undefined) {
  const attributes = `xmlns:r="${RELATION_NAMESPACE}" r:embed="${id}"`
  if (!svgId) return `<a:blip ${attributes}/>`
  const svgBlip = `<asvg:svgBlip xmlns:asvg="${SVG_NAMESPACE}" r:embed="${svgId}"/>`
  const extension = `<a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}">${svgBlip}</a:ext>`
  return `<a:blip ${attributes}><a:extLst>${extension}</a:extLst></a:blip>`
}

interface Drawing {
  /** Unique in the document. */
  number: number
  fileName: string
  description: string
  blip: string
  /** In EMU. */
  width: number
  height: number
}

function renderDrawing({ number, fileName, description, blip, width, height }: Drawing) {
  const descriptionAttribute = `descr="${escapeXml(description)}"`
  const size = `cx="${width}" cy="${height}"`
  return (
    `<w:r><w:drawing><wp:inline xmlns:wp="${DRAWING_NAMESPACE}/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent ${size}/><wp:docPr id="${number}" name="Picture ${number}" ${descriptionAttribute}/>` +
    `<a:graphic xmlns:a="${DRAWING_NAMESPACE}/main"><a:graphicData uri="${DRAWING_NAMESPACE}/picture">` +
    `<pic:pic xmlns:pic="${DRAWING_NAMESPACE}/picture">` +
    `<pic:nvPicPr><pic:cNvPr id="${number}" name="${fileName}" ${descriptionAttribute}/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill>${blip}<a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
  )
}
