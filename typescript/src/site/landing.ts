import { posix } from 'node:path'
import { escapeHtml } from '../escape-html.ts'
import { isSafeAddress } from '../page/addresses.ts'
import { getSiteFileAddress } from './addresses.ts'
import { getFolderPage, getFolderTitle, getPagesIn, type SitePages } from './pages.ts'
import { getSiteBase, type NavItem, type SiteSettings } from './settings.ts'
import { getFirstPageAddress } from './sidebar.ts'

interface LandingLink {
  address: string
  title: string
  description: string
}

/** `renderedText` is the HTML of the landing page's text. The styles are in page.css and page-ui/landing.css. */
export function renderLanding(renderedText: string | undefined, pages: SitePages, settings: SiteSettings) {
  const { title, picture, buttons = [], cards = [] } = settings.landing!
  const renderedButtons = buttons.flatMap((button) => {
    const link = getLandingLink(button, pages, settings)
    return link ? [`<a href="${escapeHtml(link.address)}">${escapeHtml(link.title)}</a>`] : []
  })
  const renderedCards = cards.flatMap((card) => {
    const link = getLandingLink(card, pages, settings)
    return link ? [renderCard({ ...link, description: card.description || link.description }, card.picture, settings)] : []
  })

  return (
    `<section class="hero"><div class="hero-words"><h1>${escapeHtml(title || settings.title)}</h1>` +
    `<div class="hero-text">${renderedText || `<p>${escapeHtml(settings.description)}</p>`}</div>` +
    (renderedButtons.length > 0 ? `<p class="hero-buttons">${renderedButtons.join('')}</p>` : '') +
    '</div>' +
    (picture ? `<img class="hero-picture" src="${getPictureAddress(picture, settings)}" alt="">` : '') +
    '</section>' +
    (renderedCards.length > 0 ? `<div class="cards">${renderedCards.join('')}</div>` : '')
  )
}

function renderCard({ address, title, description }: LandingLink, picture: string | undefined, settings: SiteSettings) {
  return (
    `<a class="card" href="${escapeHtml(address)}">` +
    (picture ? `<img src="${getPictureAddress(picture, settings)}" alt="" loading="lazy">` : '') +
    `<strong>${escapeHtml(title)}</strong>` +
    (description ? `<span>${escapeHtml(description)}</span>` : '') +
    '</a>'
  )
}

function getPictureAddress(filePath: string, settings: SiteSettings) {
  return escapeHtml(getSiteBase(settings) + getSiteFileAddress(filePath))
}

/** Undefined for a missing folder. */
function getLandingLink(item: NavItem, pages: SitePages, settings: SiteSettings): LandingLink | undefined {
  const { text = '', link = '' } = item
  if (!item.folder) {
    const address = link.startsWith('/') ? getSiteBase(settings) + link.slice(1) : link
    return { address: isSafeAddress(address) ? address : '#', title: text, description: '' }
  }

  const folder = posix.join(item.folder)
  const firstAddress = getFirstPageAddress(getPagesIn(folder, pages), folder)
  if (firstAddress === undefined) return undefined
  return {
    address: getSiteBase(settings) + firstAddress,
    title: text || getFolderTitle(folder, pages),
    description: getFolderPage(folder, pages)?.info.description ?? '',
  }
}
