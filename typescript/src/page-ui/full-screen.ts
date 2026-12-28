const PICTURE = 'figure:has(> .on-light)'

export function findClickedPicture(event: Event) {
  const target = event.target as Element
  const isFullScreen = target.closest('dialog') !== null
  return isFullScreen ? null : target.closest<HTMLElement>(PICTURE)
}

/**
 * For places where a double click opens the editor: a single click that opens the picture would have to wait for a
 * possible second one.
 */
export function addFullScreenButtons(page: Element) {
  for (const picture of page.querySelectorAll(PICTURE)) {
    const button = document.createElement('button')
    button.className = 'full-screen-open'
    button.title = 'Full screen'
    picture.append(button)
  }
}

export function isFullScreenButton(target: EventTarget | null) {
  return (target as Element).matches('.full-screen-open')
}

export function openFullScreen(picture: HTMLElement) {
  const pane = document.createElement('div')
  pane.className = 'picture-pane'
  pane.tabIndex = -1
  pane.autofocus = true // instead of the close button
  pane.append(picture.cloneNode(true))
  const button = document.createElement('button')
  button.className = 'full-screen-close'
  button.ariaLabel = 'Close'

  const dialog = document.createElement('dialog')
  dialog.className = 'page full-screen'
  dialog.append(pane, button)
  const close = () => dialog.close()
  button.addEventListener('click', close)
  pane.addEventListener('click', toggleZoom)
  addEventListener('popstate', close) // the back button, or a swipe on a phone
  dialog.addEventListener('close', () => {
    removeEventListener('popstate', close)
    dialog.remove()
  })
  document.body.append(dialog)
  dialog.showModal()
}

/** Zooms the picture in a .picture-pane in or out. The clicked spot stays under the mouse. */
export function toggleZoom(event: MouseEvent) {
  const pane = (event.target as Element).closest<HTMLElement>('.picture-pane')
  const picture = pane?.querySelector<HTMLElement>(PICTURE)
  if (!pane || !picture) return

  const { left, top } = pane.getBoundingClientRect()
  const x = event.clientX - left
  const y = event.clientY - top
  const partBefore = (pane.scrollLeft + x) / picture.offsetWidth
  const partAbove = (pane.scrollTop + y) / picture.offsetHeight
  pane.classList.toggle('is-zoomed')
  pane.scrollTo(partBefore * picture.offsetWidth - x, partAbove * picture.offsetHeight - y)
}
