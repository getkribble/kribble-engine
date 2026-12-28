import { findColouredCode, isLanguageLoaded, loadLanguages } from '../highlight/highlight.ts'
import { type CodeBlock, type Range, walk } from './markdown.ts'
import { getMarkdown, type Page } from './page.ts'

/** A piece of code on the page. page-ui/page.css has the colour of its class. */
export interface CodeColour extends Range {
  class: string
}

/**
 * Loads the languages of the code in a page. Only the colours need them, so a page can be shown before they are loaded,
 * and again afterwards.
 */
export async function loadCodeLanguages(page: Page) {
  await loadLanguages(getCodeLanguages(page))
}

export function hasLoadedCodeLanguages(page: Page) {
  return getCodeLanguages(page).every(isLanguageLoaded)
}

function getCodeLanguages(page: Page) {
  return getFencedCodeBlocks(page).map(({ language }) => language)
}

function getFencedCodeBlocks(page: Page) {
  return getMarkdown(page)
    .flatMap(({ node }) => [...walk(node)])
    .filter((node) => node.type === 'code-block')
    .filter(({ isFenced }) => isFenced)
}

/** Returns the coloured pieces of the code blocks that overlap a range, such as the visible part of an editor. */
export function getCodeColours(page: Page, { from, to }: Range) {
  return getFencedCodeBlocks(page)
    .filter((codeBlock) => codeBlock.from <= to && codeBlock.to >= from)
    .flatMap((codeBlock) => getColoursOnPage(codeBlock, to))
}

/**
 * Maps the colours from positions in the code to positions on the page, with a piece for each line. Colours depend only
 * on the code before them, so code after `end` is skipped, which keeps typing in long code blocks fast.
 */
function getColoursOnPage({ language, lines: allLines }: CodeBlock, end: number) {
  const lines = allLines.filter((line) => line.from <= end)
  const text = lines.map((line) => line.text).join('\n')
  const colours: CodeColour[] = []
  let lineIndex = 0
  let lineStart = 0 // of the line, in the code
  for (const colour of findColouredCode(language, text)) {
    for (let line = lines[lineIndex]; line && lineStart < colour.to; line = lines[lineIndex]) {
      const lineEnd = lineStart + line.text.length
      const offset = line.to - lineEnd // from the end, because the text can start in the middle of a tab
      const from = Math.max(colour.from + offset, line.from)
      const to = Math.min(colour.to + offset, line.to)
      if (from < to) colours.push({ from, to, class: colour.class })
      if (colour.to <= lineEnd) break
      lineStart = lineEnd + 1
      lineIndex++
    }
  }
  return colours
}
