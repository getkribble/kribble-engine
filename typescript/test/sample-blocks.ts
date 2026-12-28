// One block of each kind, for tests. Importing this file adds them.

import type { BlockDefinition } from '../src/blocks/block.ts'
import { addBlocks } from '../src/blocks/known-blocks.ts'

const SQUARE = { light: '#000', dark: '#fff' }

function drawSquare(size: string, theme: 'light' | 'dark') {
  const width = Number(size) || 1
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}"><rect width="${width}" height="${width}" fill="${SQUARE[theme]}"/></svg>`
  return { svg, width, height: width }
}

const blocks: BlockDefinition[] = [
  {
    kind: 'markdown',
    name: 'chapters',
    hasParts: true,
    snippet: 'chapters\n### ${1:First}\n$0\n:::',
    toHtml({ from, parts }, html) {
      const chapters = parts.map(({ heading, children }) => {
        const title = `<b>${html.writeInlines(heading.children)}</b>`
        return `<li id="${html.createId(heading)}"${html.lineMark(heading.from)}>${title}${html.writeNodes(children)}</li>`
      })
      return `<ol class="chapters"${html.lineMark(from)}>${chapters.join('')}</ol>`
    },
  },
  {
    kind: 'markdown',
    name: 'box',
    hasTitle: true,
    check: ({ title }) => (title ? undefined : 'A box needs a title.'),
    toHtml: ({ from, title, children }, html) => {
      return `<aside${html.lineMark(from)}><b>${html.escape(title)}</b>${html.writeNodes(children)}</aside>`
    },
  },
  {
    kind: 'text',
    name: 'shout',
    toHtml: ({ from, text }, html) => `<p class="shout"${html.lineMark(from)}>${html.escape(text.trim().toUpperCase())}</p>`,
  },
  {
    kind: 'drawing',
    name: 'square',
    grammar: { patterns: [{ match: '\\d+', name: 'constant.numeric' }] },
    check: ({ text }) => (Number(text) ? [] : [{ line: 1, message: 'the size is no number' }]),
    draw: ({ text }) => ({ light: drawSquare(text, 'light'), dark: drawSquare(text, 'dark') }),
  },
  {
    kind: 'markdown',
    name: 'broken',
    hasParts: true,
    check: fail,
    toHtml: fail,
    toPrint: fail,
  },
]

function fail(): never {
  throw new Error('a mistake in its code')
}

addBlocks(blocks)
