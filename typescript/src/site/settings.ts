import { basename, join, resolve } from 'node:path'
import { readFileIfExists } from '../files.ts'

export const SETTINGS_FILE = 'site.json'

export interface SiteSettings {
  title: string
  description: string
  /**
   * The address: https://docs.example.com/, or only /docs/ when the domain is unknown. Search engines and link previews
   * need the whole address.
   */
  address: string

  /** The path of a picture in the folder. */
  logo?: string
  /** Of links and buttons. */
  colour?: string
  background?: string
  darkBackground?: string
  /** "sans" for the font of the text. A serif font otherwise. */
  headingFont?: string

  /** The first page, when it isn't one of the folder's. */
  landing?: Landing
  /** The top menu. */
  nav?: NavItem[]
  /** Addresses that show as icons. */
  socialLinks?: string[]
  footer?: string
  /** The names of the languages by folder. "" is the main one. */
  languages?: Record<string, string>
  /** The dates of the last changes, such as 2026-10-14, by path. */
  dates?: Record<string, string>
}

/** A link, or a folder of the site. A folder in the top menu becomes a section with its own side menu. */
export interface NavItem {
  /** Defaults to the title of the folder's index.md. */
  text?: string
  link?: string
  folder?: string
}

/** A first page that isn't a page of the folder: a title, a text, buttons, and cards with links into the site. */
export interface Landing {
  /** Or else the site's. */
  title?: string
  /** In the page language. Default: the site description. */
  text?: string
  /** The path of a file in the folder. */
  picture?: string
  buttons?: NavItem[]
  cards?: LandingCard[]
}

export interface LandingCard extends NavItem {
  /** Default: that of the folder's index.md. */
  description?: string
  picture?: string
}

/** Without a site.json, the site has the name of the folder. A null in it counts as missing. */
export async function readSiteSettings(root: string): Promise<SiteSettings> {
  const defaults = { title: basename(resolve(root)), description: '', address: '' }
  const text = await readFileIfExists(join(root, SETTINGS_FILE))
  if (text === undefined) return defaults
  try {
    return { ...defaults, ...(JSON.parse(text, (_, value: unknown) => value ?? undefined) as Partial<SiteSettings>) }
  } catch (error) {
    throw new Error(`${SETTINGS_FILE}: ${(error as Error).message}`)
  }
}

/** The path at the start of all addresses in the site, such as /docs/. */
export function getSiteBase(settings: SiteSettings) {
  const folder = splitSiteAddress(settings).path.replace(/^\/+|\/+$/g, '')
  return folder ? `/${folder}/` : '/'
}

/** Such as https://example.com, or empty when the domain is unknown. */
export function getSiteOrigin(settings: SiteSettings) {
  const { scheme, host } = splitSiteAddress(settings)
  return host && scheme + host
}

/** Such as docs.example.com, or empty when the domain is unknown. */
export function getSiteHost(settings: SiteSettings) {
  return splitSiteAddress(settings).host
}

function splitSiteAddress({ address }: SiteSettings) {
  const [, scheme = '', host = '', path = ''] = /^(?:([^/?#]*:\/\/)([^/?#]*))?([^?#]*)/.exec(address)!
  return { scheme, host, path }
}
