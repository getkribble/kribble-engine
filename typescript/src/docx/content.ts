import type { PrintBlock, PrintCell, PrintDocument, StyledText, TextRun } from '../page/print.ts'
import { Headings } from './headings.ts'
import { ListDefinitions } from './lists.ts'
import {
  INDENT_WIDTH,
  type ParagraphFormat,
  renderParagraph,
  renderRun,
  renderText,
  SPACER,
  TWIPS_PER_INCH,
} from './paragraph.ts'
import type { PictureWriter } from './pictures.ts'
import type { Styles } from './styles.ts'
import { divideWidth, renderCell, renderTable } from './tables.ts'
import type { WordFile } from './word-file.ts'
import { RELATION_NAMESPACE } from './word-xml.ts'

const SMALLEST_HEADING = 6

/** The colours of the left border and the title, and of the background. */
interface BoxColours {
  line: string
  background?: string
}

const QUOTE_COLOURS: BoxColours = { line: 'B8BEC8' }
const CALLOUT_COLOURS: Record<string, BoxColours> = {
  note: { line: '2563EB', background: 'EFF6FF' },
  tip: { line: '15803D', background: 'F0FDF4' },
  important: { line: '7C3AED', background: 'F5F3FF' },
  warning: { line: 'B45309', background: 'FFFBEB' },
  caution: { line: 'DC2626', background: 'FEF2F2' },
}
/** At the sides of a box, in twips. */
const BOX_PADDING = 160

/** All widths are in twips. */
export class ContentWriter {
  readonly headings: Headings
  readonly lists: ListDefinitions

  /** `textWidth` is the width of the text area on the paper. */
  constructor(
    private readonly file: WordFile,
    private readonly document: PrintDocument,
    readonly styles: Styles,
    private readonly pictures: PictureWriter,
    readonly textWidth: number,
  ) {
    this.headings = new Headings(document.blocks)
    this.lists = new ListDefinitions(file)
  }

  renderTitle() {
    const { title, description } = this.document
    const subtitle = description && this.renderParagraph({ style: 'Subtitle' }, renderRun('', description))
    return this.renderParagraph({ style: 'Title' }, renderRun('', title)) + subtitle
  }

  renderContent() {
    return this.renderBlocks(this.document.blocks, 0, this.textWidth)
  }

  /** `width` starts at `left`. */
  private renderBlocks(blocks: PrintBlock[], left: number, width: number): string {
    return blocks
      .map((block) => {
        const indent = left + block.indent * INDENT_WIDTH
        return this.renderBlock(block, indent, Math.max(width - indent, TWIPS_PER_INCH))
      })
      .join('')
  }

  private renderBlock(block: PrintBlock, left: number, width: number) {
    switch (block.type) {
      case 'text':
        return this.renderParagraph({ left }, this.renderRuns(block.runs))
      case 'heading': {
        const style = `heading ${Math.min(block.level, SMALLEST_HEADING)}`
        return this.renderParagraph({ style }, this.headings.addBookmark(block.id, this.renderRuns(block.runs)))
      }
      case 'block-title': {
        const title = this.headings.addBookmark(block.id, this.renderRuns(block.runs))
        return this.renderParagraph({ style: 'Page Block Title', left }, title)
      }
      case 'list-item': {
        const { list, level, runs } = block
        const numbering = list.isTasks ? undefined : this.lists.renderItemNumbering(list, level)
        const format = { style: 'Page List', left: left + INDENT_WIDTH, hanging: INDENT_WIDTH, numbering }
        return this.renderParagraph(format, this.renderRuns(runs))
      }
      case 'code':
        return this.renderCode(block.text, block.fileName, left)
      case 'table':
        return this.renderTable(block.rows, left, width)
      case 'picture':
        return this.renderParagraph({ style: 'Page Picture', left }, this.pictures.render(block.picture, width))
      case 'box':
        return this.renderBox(block, left, width)
      case 'divider':
        return this.renderParagraph({ style: 'Page Divider', left }, '')
    }
  }

  private renderParagraph(format: ParagraphFormat, content: string) {
    return renderParagraph(format, content, this.styles)
  }

  private renderCode(text: string, fileName: string, left: number) {
    const style = 'Page Code'
    const title = fileName && this.renderParagraph({ style, left, staysWithNext: true }, renderRun('<w:b/>', fileName))
    const lines = text.replaceAll('\t', '    ').replace(/\n+$/, '').split('\n').map(renderText)
    return title + this.renderParagraph({ style, left }, `<w:r>${lines.join('<w:br/>')}</w:r>`) + SPACER
  }

  private renderTable(rows: PrintCell[][], left: number, width: number) {
    const columnWidths = divideWidth(rows, width)
    if (columnWidths.length === 0) return ''
    const renderedRows = rows.map((row, index) => {
      const properties = '<w:cantSplit/>' + (index === 0 ? '<w:tblHeader/>' : '')
      const cells = columnWidths.map((columnWidth, column) => {
        const { runs = [], alignment = '' } = row[column] ?? {} // empty when the row is too short
        const text = this.renderParagraph({ style: 'Page Table Text', alignment }, this.renderRuns(runs))
        return renderCell(columnWidth, text)
      })
      return `<w:tr><w:trPr>${properties}</w:trPr>${cells.join('')}</w:tr>`
    })
    return renderTable({ style: this.styles.getId('Page Table'), left, columnWidths }, renderedRows)
  }

  private renderBox(box: Extract<PrintBlock, { type: 'box' }>, left: number, width: number) {
    const { line, background } = CALLOUT_COLOURS[box.callout] ?? QUOTE_COLOURS
    const borders =
      `<w:tblBorders><w:left w:val="single" w:sz="24" w:space="0" w:color="${line}"/></w:tblBorders>`
    const properties =
      (background ? `<w:shd w:val="clear" w:color="auto" w:fill="${background}"/>` : '') +
      `<w:tcMar><w:top w:w="80" w:type="dxa"/><w:left w:w="${BOX_PADDING}" w:type="dxa"/>` +
      `<w:bottom w:w="20" w:type="dxa"/><w:right w:w="${BOX_PADDING}" w:type="dxa"/></w:tcMar>`

    const titleRun = renderRun(`<w:b/><w:color w:val="${line}"/>`, box.title)
    const title = box.title && this.renderParagraph({ style: 'Page Table Text', staysWithNext: true }, titleRun)
    const content = title + this.renderBlocks(box.content, 0, width - 2 * BOX_PADDING)
    const cell = renderCell(width, content || this.renderParagraph({}, ''), properties) // a cell can't be empty
    return renderTable({ left, columnWidths: [width], borders }, [`<w:tr>${cell}</w:tr>`])
  }

  private renderRuns(runs: TextRun[]) {
    return groupByAddress(runs)
      .map(({ address, runs }) => {
        const linkStart = address && this.renderLinkStart(address)
        const content = runs.map((run) => this.renderTextRun(run, linkStart !== '')).join('')
        return linkStart ? `${linkStart}${content}</w:hyperlink>` : content
      })
      .join('')
  }

  private renderTextRun(run: TextRun, isLink: boolean) {
    if (run === 'line-break') return '<w:r><w:br/></w:r>'
    if ('picture' in run) return this.pictures.render(run.picture, Math.trunc(this.textWidth / 2))
    const { text, isCode, isBold, isItalic, isStrike } = run
    let properties = ''
    if (isCode) properties += `<w:rStyle w:val="${this.styles.getId('Page Code Text')}"/>`
    else if (isLink) properties += `<w:rStyle w:val="${this.styles.getId('Hyperlink')}"/>`
    if (isBold) properties += '<w:b/>'
    if (isItalic) properties += '<w:i/>'
    if (isStrike) properties += '<w:strike/>'
    return renderRun(properties, text)
  }

  /** Returns '' for an address that Word can't read, because Word would report the document as damaged. */
  private renderLinkStart(address: string) {
    if (address.startsWith('#')) {
      const bookmark = this.headings.getBookmark(address.slice(1))
      return bookmark ? `<w:hyperlink w:anchor="${bookmark}" w:history="1">` : ''
    }
    const url = URL.parse(address)
    if (!url) return ''
    // Browsers accept these characters in a path, but Word doesn't.
    url.pathname = url.pathname.replace(/[[\]|^]/g, encodeURIComponent)
    const id = this.file.addExternalLink(url.href)
    return `<w:hyperlink xmlns:r="${RELATION_NAMESPACE}" r:id="${id}" w:history="1">`
  }
}

/** Adjacent runs with one address are one link. */
function groupByAddress(runs: TextRun[]) {
  const groups: { address: string; runs: TextRun[] }[] = []
  for (const run of runs) {
    const address = getAddress(run)
    const last = groups.at(-1)
    if (last && last.address === address) last.runs.push(run)
    else groups.push({ address, runs: [run] })
  }
  return groups
}

function getAddress(run: TextRun) {
  return (run as Partial<StyledText>).address ?? ''
}
