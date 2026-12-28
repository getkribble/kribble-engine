import { posix } from 'node:path'
import { getFolder } from '../page/addresses.ts'
import { relink } from '../page/links.ts'
import { walk } from '../page/markdown.ts'
import { getMarkdown, parsePage } from '../page/page.ts'
import { getBody } from '../page/settings.ts'

/** Pages can include each other. */
const MAX_DEPTH = 5

/**
 * Replaces lines such as <!--@include: shared/install.md--> with the text of that page. Only pages of the folder can be
 * included.
 */
export function expandIncludes(pages: Map<string, string>, pagePath: string, text: string, depth = 0): string {
  if (depth > MAX_DEPTH || !text.includes('<!--@include:')) return text
  const codeBlocks = getMarkdown(parsePage(text)).flatMap(({ node }) => [...walk(node)].filter(({ type }) => type === 'code-block'))
  return text.replace(/^[^\S\n]*<!--@include:(.*?)(?:-->)?\s*?$/gm, (line, address: string, offset: number) => {
    const isInCode = codeBlocks.some(({ from, to }) => from <= offset && offset < to)
    if (isInCode) return line
    const includedPath = posix.join(getFolder(pagePath), address.trim())
    const includedText = pages.get(includedPath)
    if (includedText === undefined) return line
    const body = expandIncludes(pages, includedPath, getBody(includedText), depth + 1)
    // The links are relative to the included page.
    return relink(body, { from: includedPath, to: pagePath, newPaths: new Map() })
  })
}
