import { getRelativePath, type LinkTarget, resolveLink, writeLinkAddress } from './addresses.ts'
import { type Address, walk } from './markdown.ts'
import { getMarkdown, type Page, parsePage } from './page.ts'
import { LineNumbers } from './text-lines.ts'

export interface PageLink extends LinkTarget {
  line: number
}

/** Links inside the space. A link to a heading of the page itself has the page's own path. */
export function getLinks(page: Page, pagePath: string): PageLink[] {
  const lineNumbers = new LineNumbers(page.source)
  return findSourceLinks(page).flatMap(({ from, text }) => {
    const line = lineNumbers.at(from)
    if (text.startsWith('#')) return [{ path: pagePath, isFolder: false, query: '', headingId: text.slice(1), line }]
    const target = resolveLink(pagePath, text)
    return target ? [{ ...target, line }] : []
  })
}

/** In the order of the text. */
export function findSourceLinks(page: Page): Address[] {
  const addresses: Address[] = []
  for (const { node } of getMarkdown(page)) {
    for (const inner of walk(node)) {
      if (inner.type === 'definition') addresses.push(inner.address)
      else if ((inner.type === 'link' || inner.type === 'image') && inner.source) {
        addresses.push({ ...inner.source, text: inner.address })
      }
    }
  }
  return addresses.sort((a, b) => a.from - b.from)
}

export interface PageMove {
  /** The old and the new path of the page with the links. Equal for a page that didn't move. */
  from: string
  to: string
  /** New paths of everything that moved, by old path. */
  newPaths: ReadonlyMap<string, string>
}

/** Updates the links in a page after a move. Only addresses change. */
export function relink(text: string, { from, to, newPaths }: PageMove) {
  let relinked = ''
  let end = 0
  for (const link of findSourceLinks(parsePage(text))) {
    const target = resolveLink(from, link.text)
    if (!target) continue
    const newPath = newPaths.get(target.path) ?? target.path
    const isSame = newPath === target.path && from === to
    if (isSame) continue

    relinked += text.slice(end, link.from) + writeLink(to, { ...target, path: newPath })
    end = link.to
  }
  return relinked + text.slice(end)
}

function writeLink(fromPage: string, { path, isFolder, query, headingId }: LinkTarget) {
  const relativePath = getRelativePath(fromPage, isFolder && path ? path + '/' : path) || './'
  const address = writeLinkAddress(relativePath)
  const rest = query + (headingId && '#' + headingId)
  return address.startsWith('<') ? address.slice(0, -1) + rest + '>' : address + rest
}

export interface LinkablePages {
  hasFolder: (path: string) => boolean
  hasPageOrFile: (path: string) => boolean
  /** Undefined when they aren't known. */
  getHeadingIds: (pagePath: string) => Set<string> | undefined
}

/** Undefined when nothing is wrong. */
export function checkLink({ path, isFolder, headingId }: PageLink, pagePath: string, pages: LinkablePages) {
  if (isFolder) return pages.hasFolder(path) ? undefined : `There is no folder ${path}.`
  if (path !== pagePath && !pages.hasPageOrFile(path)) {
    return pages.hasFolder(path) ? `${path} is a folder. Write a / at the end.` : `There is nothing at ${path}.`
  }
  const headingIds = pages.getHeadingIds(path)
  if (!headingId || !headingIds || headingIds.has(headingId)) return undefined
  return `${path === pagePath ? 'This page' : path} has no heading #${headingId}.`
}
