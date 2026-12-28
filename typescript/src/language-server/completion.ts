import { getMarkdownBlocks } from '../blocks/known-blocks.ts'
import { getRelativePath, writeLinkAddress } from '../page/addresses.ts'
import { getSortedFilePaths, getSortedPagePaths, isInAssets, readPageFolder } from '../page-folder/page-folder.ts'
import { getPagePath } from './files.ts'
import { COMPLETION_FILE, COMPLETION_SNIPPET, type CompletionItem, FORMAT_SNIPPET, type Position } from './protocol.ts'

/** `root` is the folder that is open in the editor. */
export async function complete(text: string, cursor: Position, file: string, root: string | undefined) {
  const line = text.split('\n')[cursor.line] ?? ''
  const beforeCursor = line.slice(0, cursor.character)
  if (beforeCursor.startsWith(':::')) return getBlockSnippets()

  const typed = getTypedAddress(beforeCursor)
  if (typed === undefined || root === undefined) return []
  const isInBrackets = typed.startsWith('<')
  const end = cursor.character + (isInBrackets && line[cursor.character] === '>' ? 1 : 0)
  const range = { start: { line: cursor.line, character: cursor.character - typed.length }, end: { line: cursor.line, character: end } }
  const paths = await findLinkablePaths(getPagePath(file, root), root)
  return paths.map((path): CompletionItem => ({
    label: path,
    kind: COMPLETION_FILE,
    // Editors compare it with the typed text.
    filterText: isInBrackets ? '<' + path : path,
    textEdit: { range, newText: writeLinkAddress(path) },
  }))
}

function getBlockSnippets() {
  return getMarkdownBlocks().map(({ name, snippet }): CompletionItem => ({
    label: name,
    kind: COMPLETION_SNIPPET,
    insertText: snippet ?? `${name}\n$0\n:::`,
    insertTextFormat: FORMAT_SNIPPET,
  }))
}

/**
 * Returns the start of a link address at the end of a text, such as "quests" in "See [the quests](quests". Undefined
 * when the text doesn't end in one.
 */
function getTypedAddress(text: string) {
  return /\]\((<?[^)>]*)$/.exec(text)?.[1]
}

async function findLinkablePaths(pagePath: string, root: string) {
  const folder = await readPageFolder(root)
  const pages = getSortedPagePaths(folder).filter((path) => path !== pagePath)
  const files = getSortedFilePaths(folder).filter(isInAssets)
  return [...pages, ...files].map((path) => getRelativePath(pagePath, path))
}
