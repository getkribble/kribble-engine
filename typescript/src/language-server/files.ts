// Editors name files by URIs such as file:///c%3A/docs/a.md.

import { basename, dirname, isAbsolute, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** Undefined for anything other than a local file. */
export function getPathOfUri(uri: string | null | undefined) {
  if (!uri?.startsWith('file:')) return undefined
  try {
    return fileURLToPath(uri)
  } catch {
    return undefined
  }
}

export function getUriOfPath(path: string) {
  return pathToFileURL(path).href
}

/** Returns the path from the open folder. For a page outside it, or without an open folder, it is the file name. */
export function getPagePath(file: string, root: string | undefined) {
  const isInRoot = root !== undefined && isInFolder(file, root)
  return isInRoot ? relative(root, file).split(sep).join('/') : basename(file)
}

export interface PageLocation {
  /** Links on the page can't lead out of it. */
  folder: string
  /** In it. */
  path: string
}

/** For a page outside the open folder, or without one, it is the folder of the file. */
export function findPageLocation(file: string, root: string | undefined): PageLocation {
  const folder = root !== undefined && isInFolder(file, root) ? root : dirname(file)
  return { folder, path: getPagePath(file, folder) }
}

export function isInFolder(file: string, folder: string) {
  const fromFolder = relative(folder, file)
  const leadsOut = fromFolder === '..' || fromFolder.startsWith('..' + sep) || isAbsolute(fromFolder)
  return !leadsOut
}
