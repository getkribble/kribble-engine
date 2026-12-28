import { join } from 'node:path'

/** The folder with assets/ and node_modules/. The code is in a subfolder of it, also when it is bundled into one file. */
export const PROGRAM_FOLDER = join(import.meta.dirname, '..')
