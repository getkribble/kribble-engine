import type { BlockDefinition, DrawingDefinition, MarkdownBlockDefinition, TextBlockDefinition } from './block.ts'

const NAME = /^[a-z][a-z0-9-]*$/
const KINDS = ['markdown', 'text', 'drawing']
const knownBlocks = new Map<string, BlockDefinition>()

/** Applies to all pages that are parsed afterwards. */
export function addBlocks(blocks: Iterable<BlockDefinition>) {
  for (const block of blocks) {
    const { kind, name } = block
    // Plain JavaScript isn't type-checked.
    if (!KINDS.includes(kind)) throw new Error(`"${kind}" isn't a kind of block; available: ${KINDS.join(', ')}`)
    if (!NAME.test(name)) throw new Error(`“${name}” can't be the name of a block: use lowercase letters, digits and dashes`)
    const known = knownBlocks.get(name)
    if (known && known !== block) throw new Error(`there are two blocks with the name “${name}”`)
    knownBlocks.set(name, block)
  }
}

export function findMarkdownBlock(name: string): MarkdownBlockDefinition | undefined {
  const block = knownBlocks.get(name)
  return block?.kind === 'markdown' ? block : undefined
}

/** Undefined for a block that is shown as code. */
export function findFencedBlock(language: string): TextBlockDefinition | DrawingDefinition | undefined {
  const block = knownBlocks.get(language)
  return block?.kind === 'markdown' ? undefined : block
}

export function getMarkdownBlocks() {
  return [...knownBlocks.values()].filter((block) => block.kind === 'markdown')
}

export function getDrawings() {
  return [...knownBlocks.values()].filter((block) => block.kind === 'drawing')
}

export function getColouredLanguages() {
  return [...knownBlocks.values()].filter((block) => block.kind !== 'markdown' && block.grammar).map(({ name }) => name)
}

/** Catches errors in the code of a block, so that the page still shows and can be saved. */
export function runBlock<Result>({ name }: BlockDefinition, run: () => Result, onError: (error: Error) => Result) {
  try {
    return run()
  } catch (error) {
    console.error(`The block “${name}” failed:`, error)
    return onError(error as Error)
  }
}
