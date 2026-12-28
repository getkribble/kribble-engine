const PAGE_EXTENSION = '.md'
/** The name of a folder's own page, without the extension. */
const INDEX_NAME = 'index'

/**
 * Names of a folder's own page. The first one that exists is used, and the others are ordinary pages. Git hosts show
 * README.md for a folder.
 */
const FOLDER_PAGE_NAMES = ['index.md', 'README.md', 'readme.md', 'Readme.md']

export interface LinkTarget {
  /** From the top of the space, such as guides/quests.md. A folder has no slash at its end, and the top one is ''. */
  path: string
  /** True for addresses that end in a slash or dots, such as ../guides/. */
  isFolder: boolean
  /** The part between the path and the heading, such as ?size=big. */
  query: string
  headingId: string
}

export function isPagePath(path: string) {
  return path.toLowerCase().endsWith(PAGE_EXTENSION)
}

/** Undefined when the folder has no page of its own. '' is the top of the space. */
export function findFolderPage(folder: string, hasPage: (path: string) => boolean) {
  return FOLDER_PAGE_NAMES.map((name) => (folder ? `${folder}/${name}` : name)).find(hasPage)
}

export function isFolderPage(path: string, hasPage: (path: string) => boolean) {
  return FOLDER_PAGE_NAMES.includes(getFileName(path)) && findFolderPage(getFolder(path), hasPage) === path
}

/**
 * Resolves an address on the page at `pagePath`. Undefined for links out of the space, such as websites, and for links
 * to a heading on the same page.
 */
export function resolveLink(pagePath: string, address: string): LinkTarget | undefined {
  if (address === '' || /^[#/]/.test(address) || hasScheme(address)) return undefined
  const [, writtenPath, query, headingId] = /^([^?#]*)([^#]*)#?(.*)$/s.exec(address) as unknown as string[]
  const relativePath = decodePath(writtenPath!)
  const path = joinPath(getFolder(pagePath), relativePath)
  const isFolder = ['', '.', '..'].includes(getFileName(relativePath))
  return path === undefined ? undefined : { path, isFolder, query: query!, headingId: headingId! }
}

/** Undefined for a path that leads out of the top folder. */
function joinPath(folder: string, path: string): string | undefined {
  const parts: string[] = []
  for (const part of `${folder}/${path}`.split('/')) {
    if (part === '..') {
      if (parts.length === 0) return undefined
      parts.pop()
    } else if (part !== '' && part !== '.') {
      parts.push(part)
    }
  }
  return parts.join('/')
}

export function decodePath(path: string) {
  try {
    return decodeURIComponent(path)
  } catch {
    return path // a % outside an escape
  }
}

/** Returns '' at the top of the space. */
export function getFolder(path: string) {
  return path.slice(0, Math.max(path.lastIndexOf('/'), 0))
}

export function getFileName(path: string) {
  return path.slice(path.lastIndexOf('/') + 1)
}

export function hasScheme(address: string) {
  return /^[^:/?#]+:/.test(address)
}

/** False for addresses that could run code, such as javascript:. */
export function isSafeAddress(address: string) {
  return !hasScheme(address) || /^(https?|mailto|tel):/i.test(address)
}

/** Such as ../quests.md. */
export function getRelativePath(fromPage: string, to: string) {
  const folder = getFolder(fromPage)
  const fromFolders = folder ? folder.split('/') : []
  const toParts = to.split('/')
  let common = 0
  while (common < fromFolders.length && common < toParts.length - 1 && fromFolders[common] === toParts[common]) common++
  return '../'.repeat(fromFolders.length - common) + toParts.slice(common).join('/')
}

export function writeLinkAddress(path: string) {
  // These would end the path.
  const address = path.replace(/[%?#]/g, escapeCharacter)
  return /[ ()]/.test(address) ? `<${address}>` : address
}

/**
 * A page's address on a website: without .md, and the folder for a folder's own page. Empty for that of the top folder.
 */
export function getPageAddress(pagePath: string) {
  const address = pagePath.endsWith(PAGE_EXTENSION) ? pagePath.slice(0, -PAGE_EXTENSION.length) : pagePath
  if (address === INDEX_NAME) return ''
  return address.endsWith('/' + INDEX_NAME) ? address.slice(0, -INDEX_NAME.length) : address
}

/** Returns the file name, or the folder name for a folder's own page. */
export function getTitleFromPath(pagePath: string) {
  const fileName = getFileName(pagePath)
  const folder = getFolder(pagePath)
  if (folder && FOLDER_PAGE_NAMES.includes(fileName)) return getFileName(folder)
  return fileName.endsWith(PAGE_EXTENSION) ? fileName.slice(0, -PAGE_EXTENSION.length) : fileName
}

/** Keeps slashes. */
export function escapePath(path: string) {
  return encodeURI(path.toWellFormed()).replace(/[?#!'()*]/g, escapeCharacter)
}

function escapeCharacter(character: string) {
  return '%' + character.charCodeAt(0).toString(16).toUpperCase()
}

export function isVideo(address: string) {
  return /\.(mp4|webm|mov|m4v)$/i.test(address.replace(/\?.*$/s, ''))
}

/** The address of a website's embedded player or viewer for one of its pages. Undefined for unknown websites. */
export function getEmbedAddress(address: string): string | undefined {
  if (!/^https?:/i.test(address) || !URL.canParse(address)) return undefined
  const { hostname, pathname, searchParams } = new URL(address)
  const [firstPart = '', secondPart] = pathname.split('/').slice(1)
  switch (hostname.replace(/^www\./, '')) {
    case 'youtube.com':
    case 'm.youtube.com': {
      const id = searchParams.get('v')
      return id ? 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) : undefined
    }
    case 'youtu.be':
      return firstPart ? 'https://www.youtube-nocookie.com/embed/' + firstPart : undefined
    case 'vimeo.com': {
      const id = pathname.split('/').find((part) => /^\d+$/.test(part))
      return id && 'https://player.vimeo.com/video/' + id
    }
    case 'loom.com':
      return firstPart === 'share' && secondPart ? 'https://www.loom.com/embed/' + secondPart : undefined
    case 'figma.com':
      return 'https://www.figma.com/embed?embed_host=share&url=' + encodeURIComponent(address)
    case 'codesandbox.io':
      return firstPart === 's' && secondPart ? 'https://codesandbox.io/embed/' + secondPart : undefined
    case 'stackblitz.com':
      return pathname.startsWith('/edit/') ? `https://stackblitz.com${pathname}?embed=1` : undefined
  }
  return undefined
}
