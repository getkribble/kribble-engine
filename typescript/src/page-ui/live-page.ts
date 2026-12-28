import {
  addBlockBehaviour,
  type BlockBehaviour,
  handleBlockClick,
  revealElement,
  showBlocks,
} from './block-behaviour.ts'
import { addFullScreenButtons, findClickedPicture, isFullScreenButton, openFullScreen } from './full-screen.ts'
import { handleCopyClick } from './page.ts'

/** Lines count from 1. */
interface Place {
  topLine: number
  cursorLine: number
}

export async function showLivePage() {
  const root = document.querySelector<HTMLElement>('.page')!
  await loadBehaviours(JSON.parse(root.dataset.behaviours!) as string[])

  const livePage = new LivePage(root)
  const events = new EventSource('events')
  events.addEventListener('content', ({ data }: MessageEvent<string>) => {
    const { uri, html } = JSON.parse(data) as { uri: string; html: string }
    livePage.showContent(uri, html)
  })
  events.addEventListener('place', ({ data }: MessageEvent<string>) => livePage.showPlace(JSON.parse(data) as Place))
  root.addEventListener('click', (event) => handleClick(event, root))
  root.addEventListener('dblclick', openLineInEditor)
  if (parent !== window) addEventListener('keydown', sendKeyToParent)
}

/** A block whose behaviour fails to load is still shown. */
async function loadBehaviours(paths: string[]) {
  for (const path of paths) {
    try {
      const address = new URL(`blocks/${path}`, document.baseURI).href
      const module = (await import(/* @vite-ignore */ address)) as { default: BlockBehaviour }
      addBlockBehaviour(module.default)
    } catch (error) {
      console.error(`The behaviour in ${path} can't be used:`, error)
    }
  }
}

class LivePage {
  private uri = ''
  private place: Place = { topLine: 1, cursorLine: 1 }
  /**
   * The HTML from the server for each element on the page. The elements themselves can differ, for example after a
   * click on a tab.
   */
  private sources: Element[] = []

  constructor(private readonly root: HTMLElement) {}

  showContent(uri: string, html: string) {
    this.replaceElements(html)
    this.showCursor()
    if (uri !== this.uri) this.scrollToTopLine()
    this.uri = uri
  }

  showPlace(place: Place) {
    const { topLine, cursorLine } = this.place
    this.place = place
    if (place.cursorLine !== cursorLine) this.showCursor()
    if (place.topLine !== topLine) this.scrollToTopLine()
  }

  /** Replaces only changed elements, so that other pictures and videos don't load again. */
  private replaceElements(html: string) {
    const template = document.createElement('template')
    template.innerHTML = html
    const newSources = [...template.content.children]
    const oldElements = [...this.root.children]
    const [start, end] = this.findEqualElements(newSources)

    const added = document.createElement('div')
    added.append(...newSources.slice(start, newSources.length - end).map((source) => source.cloneNode(true)))
    addFullScreenButtons(added)
    showBlocks(added)

    for (const element of oldElements.slice(start, oldElements.length - end)) element.remove()
    const following = this.root.children[start] ?? null
    for (const element of [...added.children]) this.root.insertBefore(element, following)
    this.sources = newSources
  }

  /** Counts the unchanged elements at the start and at the end. Their lines may differ. */
  private findEqualElements(newSources: Element[]) {
    const oldSources = this.sources
    const elements = [...this.root.children]
    const shorter = Math.min(oldSources.length, newSources.length)
    let start = 0
    while (start < shorter && keepElement(elements[start]!, oldSources[start]!, newSources[start]!)) start++
    let end = 0
    while (
      end < shorter - start &&
      keepElement(elements.at(-1 - end)!, oldSources.at(-1 - end)!, newSources.at(-1 - end)!)
    ) end++
    return [start, end] as const
  }

  /** Opens the blocks around the text at the cursor, such as a tab, and scrolls to it. */
  private showCursor() {
    const element = getMarkedElements(this.root).findLast((element) => getLine(element) <= this.place.cursorLine)
    if (!element) return
    revealElement(this.root, element)
    element.scrollIntoView({ block: 'nearest' })
  }

  /** Aligns the top of the page with the top of the editor. */
  private scrollToTopLine() {
    const { topLine } = this.place
    const elements = getMarkedElements(this.root).filter((element) => element.getClientRects().length > 0)
    const before = elements.findLast((element) => getLine(element) <= topLine)
    if (topLine === 1 || !before) {
      scrollTo(0, 0)
      return
    }

    const after = elements.find((element) => getLine(element) > topLine)
    const start = before.getBoundingClientRect().top
    const end = after?.getBoundingClientRect().top ?? this.root.getBoundingClientRect().bottom
    const linesBetween = (after ? getLine(after) : topLine + 1) - getLine(before)
    const share = (topLine - getLine(before)) / linesBetween
    scrollBy(0, start + (end - start) * share)
  }
}

/** Returns true when an element can stay for a new source, and updates its lines. */
function keepElement(element: Element, oldSource: Element, newSource: Element) {
  copyLines(newSource, oldSource)
  if (!oldSource.isEqualNode(newSource)) return false
  copyLines(newSource, element)
  return true
}

function copyLines(from: Element, to: Element) {
  const marked = [to, ...getMarkedElements(to)]
  for (const [index, element] of [from, ...getMarkedElements(from)].entries()) {
    const line = element.getAttribute('data-line')
    if (line !== null) marked[index]?.setAttribute('data-line', line)
  }
}

function getMarkedElements(root: Element) {
  return [...root.querySelectorAll('[data-line]')]
}

function getLine(element: Element) {
  return Number(element.getAttribute('data-line'))
}

// ---- clicks ----

function handleClick(event: MouseEvent, root: HTMLElement) {
  if (handleBlockClick(event, root)) return
  void handleCopyClick(event)
  const picture = findClickedPicture(event)
  if (picture && isFullScreenButton(event.target)) openFullScreen(picture)

  const href = (event.target as Element).closest('a')?.getAttribute('href')
  if (!href) return
  event.preventDefault()
  if (href.startsWith('#')) showHeading(root, decodeURIComponent(href.slice(1)))
  else void openInEditor({ href })
}

function showHeading(root: HTMLElement, id: string) {
  const heading = document.getElementById(id)
  if (!heading) return
  revealElement(root, heading)
  heading.scrollIntoView()
}

/** Opens the text of the clicked element, unless clicks on it already have a function. */
function openLineInEditor(event: MouseEvent) {
  const target = event.target as Element
  const line = target.closest('[data-line]')
  if (!line || target.closest('a, button, summary, video')) return
  getSelection()?.removeAllRanges() // the word that the browser selected
  void openInEditor({ line: getLine(line) })
}

/** Editors get no key events from a frame, so they are passed on for shortcuts. */
function sendKeyToParent({ key, code, keyCode, ctrlKey, shiftKey, altKey, metaKey, repeat }: KeyboardEvent) {
  parent.postMessage({ keydown: { key, code, keyCode, ctrlKey, shiftKey, altKey, metaKey, repeat } }, '*')
}

async function openInEditor(target: { line: number } | { href: string }) {
  await fetch('open', { method: 'POST', body: JSON.stringify(target) })
}
