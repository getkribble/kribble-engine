// Only for Node. A browser gets the list from the server.

import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { BlockDefinition } from './block.ts'
import { addBlocks } from './known-blocks.ts'

const DEFINITION_FILE = 'block.js'
const STYLES_FILE = 'styles.css'
const BEHAVIOUR_FILE = 'behaviour.js'

/** Paths in the folder with all blocks. */
export interface AddedBlockFiles {
  definition: string
  styles?: string
  behaviour?: string
}

/** A block that fails to load is logged and left out. */
export async function addBlocksFromFolder(folder: string) {
  for (const { definition } of await findAddedBlocks(folder)) {
    try {
      const address = pathToFileURL(resolve(folder, definition)).href
      const module = (await import(address)) as { default: BlockDefinition }
      addBlocks([module.default])
    } catch (error) {
      console.error(`The block in ${join(folder, definition)} can't be used: ${(error as Error).message}`)
    }
  }
}

export async function findAddedBlocks(folder: string): Promise<AddedBlockFiles[]> {
  const names = (await readdir(folder)).filter((name) => existsSync(join(folder, name, DEFINITION_FILE)))
  return names.sort().map((name) => {
    const findFile = (file: string) => (existsSync(join(folder, name, file)) ? `${name}/${file}` : undefined)
    return { definition: `${name}/${DEFINITION_FILE}`, styles: findFile(STYLES_FILE), behaviour: findFile(BEHAVIOUR_FILE) }
  })
}
