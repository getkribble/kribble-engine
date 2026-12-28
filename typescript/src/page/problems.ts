import { findFencedBlock, findMarkdownBlock, getMarkdownBlocks, runBlock } from '../blocks/known-blocks.ts'
import { CALLOUT_KINDS, isCalloutKind, readCalloutMarker } from './callouts.ts'
import { type CodeBlock, type Quote, type Range, walk } from './markdown.ts'
import { type Block, getMarkdown, type Page, type PageNode } from './page.ts'
import { capitalize } from './plain-text.ts'
import { findUnfinishedTable, getRows } from './tables.ts'
import { findLineEnd, LineNumbers } from './text-lines.ts'
import { getTitleHeading } from './titles.ts'

export interface PageProblem {
  /** Counted from 1. */
  line: number
  message: string
}

/** From top to bottom. Every drawing is checked, so this is slow for pages with many of them. */
export function getProblems(page: Page): PageProblem[] {
  const problems = [...findTextProblems(page), ...findProblemsInFencedBlocks(page)]
  return problems.sort((a, b) => a.line - b.line)
}

function findTextProblems(page: Page): PageProblem[] {
  const lineNumbers = new LineNumbers(page.source)
  const problems: PageProblem[] = []
  function add(offset: number, message: string | undefined) {
    if (message) problems.push({ line: lineNumbers.at(offset), message })
  }

  for (const block of findBlocks(page.nodes)) {
    add(block.from, checkOpeningLine(block))
    add(block.from, checkContent(block))
  }
  for (const block of page.unclosedBlocks) {
    add(block.from, 'This block is never closed. Add a line with ::: where it ends.')
  }
  for (const closing of page.strayClosings) add(closing.from, 'There is no open block for this ::: to close.')
  for (const { node } of getMarkdown(page)) {
    for (const inner of walk(node)) {
      if (inner.type === 'quote') add(inner.children[0]?.from ?? inner.from, checkCallout(inner, page.source))
      const table = inner.type === 'paragraph' ? findUnfinishedTable(page.source, inner) : undefined
      if (table) add(table.from, describeUnfinishedTable(page.source, table))
    }
  }
  add(getTextStart(page), checkTitle(page))
  return problems.sort((a, b) => a.line - b.line)
}

function describeUnfinishedTable(source: string, table: Range) {
  const [header, dashes] = getRows(source, table).map((cells) => cells.length)
  return `The first line of this table has ${header} columns, but the line with the dashes has ${dashes}. Each column needs its own ---.`
}

function* findBlocks(nodes: PageNode[]): Generator<Block> {
  for (const node of nodes) {
    if (node.type !== 'block') continue
    yield node
    yield* findBlocks(node.children)
    for (const part of node.parts) yield* findBlocks(part.children)
  }
}

function checkOpeningLine({ name, title }: Block) {
  const definition = findMarkdownBlock(name)
  if (definition) {
    if (!title || definition.hasTitle) return undefined
    const hint = definition.hasParts ? ' Give each part a heading instead.' : ''
    return `:::${name} can't have a title.${hint}`
  }
  if (name === 'callout' || isCalloutKind(name)) {
    return 'Write a callout as a quote: > [!NOTE] on its first line, and > before every other line.'
  }
  const names = getMarkdownBlocks().map((block) => block.name)
  const hint = names.length > 0 ? ` The blocks are ${joinWords(names)}.` : ''
  return `There is no block called “${name}”.${hint}`
}

function checkContent(block: Block) {
  const { name, parts, children } = block
  const definition = findMarkdownBlock(name)
  if (!definition) return undefined
  if (definition.hasParts && parts.length === 0) return `Start each part of ${name} with a heading, such as ### Title.`
  if (definition.hasParts && children.length > 0) return `Text before the first heading is shown above the ${name}.`
  return runBlock(definition, () => definition.check?.(block), describeFailure)
}

function describeFailure({ message }: Error) {
  return `This block failed: ${message}`
}

function joinWords(words: readonly string[]) {
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words.join()
}

function checkCallout(quote: Quote, source: string) {
  const first = quote.children[0]
  if (quote.callout || first?.type !== 'paragraph') return undefined
  const marker = readCalloutMarker(source.slice(first.from, findLineEnd(source, first.from)))
  if (!marker) return undefined
  if (isCalloutKind(marker.kind)) return `Write the text of a callout on the line after [!${marker.kind.toUpperCase()}].`
  return `There is no callout called “${marker.kind}”. The callouts are ${joinWords(CALLOUT_KINDS)}.`
}

function checkTitle(page: Page) {
  const isEmpty = page.source.slice(page.bodyStart).trim() === ''
  return isEmpty || getTitleHeading(page) ? undefined : 'Start the page with its name, such as # Backup policy.'
}

function getTextStart({ source, bodyStart }: Page) {
  return bodyStart + source.slice(bodyStart).search(/[^ \t\r\n]|$/)
}

function findProblemsInFencedBlocks(page: Page): PageProblem[] {
  const lineNumbers = new LineNumbers(page.source)
  const codeBlocks = getMarkdown(page)
    .flatMap(({ node }) => [...walk(node)])
    .filter((node) => node.type === 'code-block')
  return codeBlocks.flatMap((codeBlock: CodeBlock) => {
    const definition = findFencedBlock(codeBlock.language)
    if (!definition?.check) return []
    const problems = runBlock(definition, () => definition.check!(codeBlock), (error) => {
      return [{ line: 0, message: describeFailure(error) }]
    })
    const lineOfFence = lineNumbers.at(codeBlock.from)
    const subject = capitalize(definition.name)
    return problems.map(({ line, message }) => ({ line: lineOfFence + line, message: `${subject}: ${message}` }))
  })
}
