import { revealElement } from './block-behaviour.ts'

/** Opens the blocks around the heading in the page's address, and scrolls to it. */
export function showHeadingInAddress() {
  const id = decodeURIComponent(location.hash.slice(1))
  if (!id) return
  const heading = document.getElementById(id) ?? findHeadingByOldId(id)
  if (!heading) return

  revealElement(document.body, heading)
  if (heading.id === id) heading.scrollIntoView()
  else location.replace(`#${heading.id}`)
}

/** Kribble 1 had other ids for headings, such as block-break for block_break. This finds them in old links. */
function findHeadingByOldId(id: string) {
  const headings = [...document.querySelectorAll('.page [id]')]
  return headings.find((heading) => getOldId(heading.id) === id)
}

function getOldId(id: string) {
  return id.replaceAll('_', '-').replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '')
}
