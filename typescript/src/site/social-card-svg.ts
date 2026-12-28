import { escapeXml } from '../escape-xml.ts'
import {
  fitLines,
  type Measure,
  measureFraunces,
  measureInter,
  shortenText,
  wrapText,
} from './text-fitting.ts'

export interface SocialCard {
  site: string
  /** An address, which can be a data: address. Defaults to the first letter of `site`. */
  logo?: string
  title: string
  description: string
  /** The folders of the page, such as Guides / Setup. */
  trail: string
  /** Such as docs.example.com. */
  host: string
  /** Such as #d97706. */
  colour?: string
  background?: string
  hasSerifTitle: boolean
}

// The size that social networks use.
const WIDTH = 1200
const HEIGHT = 630

const MARGIN_LINE = 92
const TEXT_LEFT = 132
const TEXT_WIDTH = 640
const SITE_Y = 84
const FOOTER_Y = HEIGHT - 62
export const LOGO_SIZE = 34
const LINE_DISTANCE = 42

const DEFAULT_COLOUR = '#d97706'
const DEFAULT_BACKGROUND = '#faf7f1'
const DARK_TEXT = '#1c1917'
const SOFT_TEXT = '#57534e'
const QUIET_TEXT = '#78716c'

const isColour = (text: string | undefined) => /^#[0-9a-f]{6}$/i.test(text ?? '')

export function drawSocialCard(card: SocialCard) {
  const colour = isColour(card.colour) ? card.colour! : DEFAULT_COLOUR
  const background = isColour(card.background) ? card.background! : DEFAULT_BACKGROUND
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" font-family="Inter">` +
    drawSheet(colour, background) +
    drawNotes(colour) +
    drawSite(card, colour) +
    drawTitle(card) +
    drawFooter(card, colour) +
    '</svg>'
  )
}

function drawSheet(colour: string, background: string) {
  const lines: string[] = []
  for (let y = 66; y < HEIGHT; y += LINE_DISTANCE) lines.push(`M${MARGIN_LINE} ${y}h${WIDTH}v1h-${WIDTH}z`)
  return (
    `<radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="${WIDTH}" cy="${HEIGHT}" r="720">` +
    `<stop stop-color="${colour}" stop-opacity="0.18"/><stop offset="1" stop-color="${colour}" stop-opacity="0"/>` +
    '</radialGradient>' +
    `<rect width="100%" height="100%" fill="${background}"/><rect width="100%" height="100%" fill="url(#glow)"/>` +
    `<path d="${lines.join('')}" fill="${QUIET_TEXT}" fill-opacity="0.06"/>` +
    `<rect x="${MARGIN_LINE - 2}" width="3" height="100%" fill="${colour}" fill-opacity="0.55"/>`
  )
}

const NOTE = { width: 330, height: 420, corner: 18 }

/** Two rotated cards. The front one has lines that look like text. */
function drawNotes(colour: string) {
  const left = -NOTE.width / 2 + 34
  const top = -NOTE.height / 2
  const drawLine = (y: number, width: number, thickness: number, fill: string, opacity: number) => {
    const position = `x="${left}" y="${top + y}" width="${width}" height="${thickness}" rx="${thickness / 2}"`
    return `<rect ${position} fill="${fill}" fill-opacity="${opacity}"/>`
  }
  const text = [
    drawLine(44, 150, 18, colour, 1),
    drawLine(96, 250, 10, QUIET_TEXT, 0.28),
    drawLine(122, 220, 10, QUIET_TEXT, 0.28),
    drawLine(148, 236, 10, QUIET_TEXT, 0.28),
    drawLine(194, 120, 12, DARK_TEXT, 0.55),
    drawLine(226, 246, 10, QUIET_TEXT, 0.28),
    drawLine(252, 180, 10, QUIET_TEXT, 0.28),
  ]
  const box =
    `<rect x="${left}" y="${top + 300}" width="${NOTE.width - 68}" height="88" rx="12" ` +
    `fill="${colour}" fill-opacity="0.14"/>`
  return drawNote(1060, 330, 7, '') + drawNote(990, 360, -5, text.join('') + box)
}

/** Draws a card around a point, rotated by `degrees`. The point is the origin of `content`. */
function drawNote(centreX: number, centreY: number, degrees: number, content: string) {
  const drawBox = (grow: number, attributes: string) => {
    const width = NOTE.width + grow
    const height = NOTE.height + grow
    const position = `x="${-width / 2}" y="${-height / 2}" width="${width}" height="${height}"`
    return `<rect ${position} rx="${NOTE.corner + grow / 2}" ${attributes}/>`
  }
  // Stacked, nearly transparent boxes make a soft shadow.
  const shadow = [5, 10, 15, 20, 25, 30].map((grow) => drawBox(grow, `fill="${SOFT_TEXT}" fill-opacity="0.025"`))
  return (
    `<g transform="translate(${centreX} ${centreY}) rotate(${degrees})">` +
    `<g transform="translate(6 14)">${shadow.join('')}</g>${drawBox(0, 'fill="white"')}${content}</g>`
  )
}

function drawSite({ site, logo }: SocialCard, colour: string) {
  const size = 26
  const square = `x="${TEXT_LEFT}" y="${SITE_Y - LOGO_SIZE / 2}" width="${LOGO_SIZE}" height="${LOGO_SIZE}"`
  const [firstLetter = ''] = site
  const mark = logo
    ? `<image ${square} href="${escapeXml(logo)}"/>`
    : `<rect ${square} rx="8" fill="${colour}"/>` +
      `<text x="${TEXT_LEFT + LOGO_SIZE / 2}" y="${SITE_Y + 7}" text-anchor="middle" font-size="20" ` +
      `font-weight="600" fill="white">${escapeXml(firstLetter.toUpperCase())}</text>`
  const nameLeft = LOGO_SIZE + 14
  const name = shortenText(site, TEXT_WIDTH - nameLeft, measureInter(size, true))
  return mark + drawText(name, TEXT_LEFT + nameLeft, SITE_Y + 9, { size, weight: 600, fill: SOFT_TEXT })
}

const TITLE_SIZES = [76, 68, 60, 52, 46]
const TITLE_LINE_HEIGHT = 1.12
const MAX_TITLE_LINES = 3
const DESCRIPTION_SIZE = 29
const DESCRIPTION_LINE_HEIGHT = 40
const MAX_DESCRIPTION_LINES = 2
const MAX_LINES = 5 // of both, with the gap between them as one
const GAP = 20

/** Draws the title as large as fits, with the description below, centred between site and footer. */
function drawTitle({ title, description, hasSerifTitle }: SocialCard) {
  const { size, lines } = fitTitle(title, hasSerifTitle)
  const measureDescription = measureInter(DESCRIPTION_SIZE, false)
  const descriptionLines = fitLines(
    wrapText(description, TEXT_WIDTH, measureDescription),
    Math.min(MAX_DESCRIPTION_LINES, MAX_LINES - lines.length - 1),
    TEXT_WIDTH,
    measureDescription,
  )

  const titleHeight = lines.length * size * TITLE_LINE_HEIGHT
  const descriptionHeight = descriptionLines.length > 0 ? GAP + descriptionLines.length * DESCRIPTION_LINE_HEIGHT : 0
  const top = (SITE_Y + FOOTER_Y - titleHeight - descriptionHeight) / 2
  const titleFont = hasSerifTitle ? { size, weight: 600, family: 'Fraunces' } : { size, weight: 700 }
  const drawnTitle = lines.map((line, index) => {
    const y = top + index * size * TITLE_LINE_HEIGHT + size * 0.9
    return drawText(line, TEXT_LEFT, y, { ...titleFont, fill: DARK_TEXT })
  })
  const drawnDescription = descriptionLines.map((line, index) => {
    const y = top + titleHeight + GAP + index * DESCRIPTION_LINE_HEIGHT + 28
    return drawText(line, TEXT_LEFT, y, { size: DESCRIPTION_SIZE, weight: 400, fill: SOFT_TEXT })
  })
  return drawnTitle.join('') + drawnDescription.join('')
}

function fitTitle(title: string, hasSerifTitle: boolean) {
  const getMeasure = (size: number): Measure => (hasSerifTitle ? measureFraunces(size) : measureInter(size, true))
  const size =
    TITLE_SIZES.find((size) => {
      const lines = wrapText(title, TEXT_WIDTH, getMeasure(size))
      return lines.length <= MAX_TITLE_LINES && lines.every((line) => getMeasure(size)(line) <= TEXT_WIDTH)
    }) ?? TITLE_SIZES.at(-1)!
  const measure = getMeasure(size)
  return { size, lines: fitLines(wrapText(title, TEXT_WIDTH, measure), MAX_TITLE_LINES, TEXT_WIDTH, measure) }
}

function drawFooter({ trail, host }: SocialCard, colour: string) {
  const font = { size: 22, weight: 500 }
  const measure = measureInter(font.size, true)
  const shownTrail = shortenText(trail, TEXT_WIDTH / 2, measure)
  const hostLeft = shownTrail ? measure(shownTrail) + 24 : 0
  const shownHost = shortenText(host, TEXT_WIDTH - hostLeft, measure)
  return (
    drawText(shownTrail, TEXT_LEFT, FOOTER_Y, { ...font, fill: colour }) +
    drawText(shownHost, TEXT_LEFT + hostLeft, FOOTER_Y, { ...font, fill: QUIET_TEXT })
  )
}

interface TextLook {
  size: number
  weight: number
  fill: string
  family?: string
}

function drawText(text: string, x: number, y: number, { size, weight, fill, family }: TextLook) {
  const font = (family ? `font-family="${family}" ` : '') + `font-size="${size}" font-weight="${weight}"`
  return `<text x="${x}" y="${y}" ${font} fill="${fill}">${escapeXml(text)}</text>`
}
