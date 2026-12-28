import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getFolder, isPagePath } from '../page/addresses.ts'

/** Paths use / and start at the folder. */
export interface PageFolder {
  /** The path on this computer. */
  root: string
  /** The text of each page, by path. */
  pages: Map<string, string>
  /** The paths of all other files. */
  files: Set<string>
}

/** The name of folders for uploaded files. */
export const ASSETS_FOLDER = '_assets'

/**
 * Skips names that start with a dot, node_modules, and the path `skippedPath`. Also skips symbolic links, because a
 * folder from someone else could publish other files of this computer with them.
 */
export async function readPageFolder(root: string, skippedPath?: string): Promise<PageFolder> {
  const folder: PageFolder = { root, pages: new Map(), files: new Set() }

  async function readInto(folderPath: string) {
    for (const entry of await readdir(join(root, folderPath), { withFileTypes: true })) {
      const path = folderPath ? `${folderPath}/${entry.name}` : entry.name
      if (isIgnoredName(entry.name) || entry.isSymbolicLink() || path === skippedPath) continue
      if (entry.isDirectory()) await readInto(path)
      else if (isPagePath(path)) folder.pages.set(path, await readFile(join(root, path), 'utf8'))
      else folder.files.add(path)
    }
  }

  await readInto('')
  return folder
}

export function isIgnoredName(name: string) {
  return name.startsWith('.') || name === 'node_modules' || name === '__MACOSX'
}

export function isInAssets(path: string) {
  return getFolder(path).split('/').includes(ASSETS_FOLDER)
}

export function getSortedPagePaths(folder: PageFolder) {
  return [...folder.pages.keys()].sort()
}

export function getSortedFilePaths(folder: PageFolder) {
  return [...folder.files].sort()
}
