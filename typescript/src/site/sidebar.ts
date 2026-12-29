import { hasOnlyTitle } from '../page/titles.ts'
import type { SitePage, SitePages } from './pages.ts'

/** Links start with / and don't include the site's base. */
export interface SidebarItem {
  text: string
  /** Undefined without a text. */
  link?: string
  items?: SidebarItem[]
}

/** A page or a folder while the menu is being built. */
interface MenuFolder {
  item: SidebarItem
  order: number
  hasOnlyTitle: boolean
  /** By file or folder name. Empty for pages. */
  children: Map<string, MenuFolder>
}

/**
 * Builds the menu of the pages in a folder. Each folder has the title, link and order of its own page, but no link when
 * that page has only a title.
 */
export function buildSidebar(pages: SitePages, topFolder: string): SidebarItem[] {
  const top = createMenuFolder('')
  const prefixLength = topFolder ? topFolder.length + 1 : 0
  for (const { path, page, info, address, isFolderPage } of pages.values()) {
    const names = path.slice(prefixLength).split('/')
    const fileName = names.pop()!
    const parent = names.reduce(getChild, top)

    const isPageOfTop = isFolderPage && parent === top
    if (isPageOfTop && hasOnlyTitle(page) && pages.size > 1) continue
    // The order of a folder's own page is the position of the folder, so inside the folder it always comes first.
    // Pages and folders without an order come after the others.
    const entry = isFolderPage && !isPageOfTop ? parent : getChild(parent, fileName)
    entry.item = { text: info.title, link: '/' + address }
    entry.order = isPageOfTop ? -Infinity : (info.order ?? Infinity)
    entry.hasOnlyTitle = hasOnlyTitle(page)
  }
  return getSidebarItems(top)
}

function createMenuFolder(name: string): MenuFolder {
  return { item: { text: name }, order: Infinity, hasOnlyTitle: false, children: new Map() }
}

/** Adds the child when it is missing. */
function getChild(folder: MenuFolder, name: string) {
  const child = folder.children.get(name) ?? createMenuFolder(name)
  folder.children.set(name, child)
  return child
}

function getSidebarItems(folder: MenuFolder): SidebarItem[] {
  return [...folder.children.values()].sort(compareEntries).map((child) => {
    if (child.children.size === 0) return child.item
    const link = child.hasOnlyTitle ? undefined : child.item.link
    return { ...child.item, link, items: getSidebarItems(child) }
  })
}

function compareEntries(a: MenuFolder, b: MenuFolder) {
  return (
    compareValues(a.order, b.order) ||
    compareValues(a.item.text.toLowerCase(), b.item.text.toLowerCase()) ||
    compareValues(a.item.link ?? '', b.item.link ?? '')
  )
}

function compareValues<Value extends string | number>(a: Value, b: Value) {
  if (a === b) return 0
  return a < b ? -1 : 1
}

/** In reading order. */
export function getSidebarLinks(items: SidebarItem[]): string[] {
  return items.flatMap(({ link, items = [] }) => [...(link ? [link] : []), ...getSidebarLinks(items)])
}

/** The first page in the menu of a folder. Undefined for a folder without pages. */
export function getFirstPageAddress(pages: Map<string, SitePage>, folder: string) {
  return getSidebarLinks(buildSidebar(pages, folder))[0]?.slice(1)
}
