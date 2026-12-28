// Kribble's own messages start with page/. docs/language-server.md lists them.

import { statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import { getDrawings } from '../blocks/known-blocks.ts'
import { type EditorTarget, type LivePageFolders, LivePageServer } from '../live-page/live-page-server.ts'
import { decodePath, hasScheme, isSafeAddress } from '../page/addresses.ts'
import { drawPicture } from '../page/drawings.ts'
import { getHeadingIds, getPageInfo } from '../page/info.ts'
import { checkLink, getLinks, type LinkablePages } from '../page/links.ts'
import { type Page, parsePage } from '../page/page.ts'
import { getProblems, type PageProblem } from '../page/problems.ts'
import { getSyntaxRanges } from '../page/syntax-ranges.ts'
import { getTableLayouts } from '../page/tables.ts'
import { complete } from './completion.ts'
import { findPageLocation, getPagePath, getPathOfUri, getUriOfPath } from './files.ts'
import {
  type Diagnostic,
  type DocumentLink,
  type DocumentParams,
  INTERNAL_ERROR,
  METHOD_NOT_FOUND,
  type Position,
  readMessages,
  SEVERITY_WARNING,
  SYNC_FULL_TEXT,
  writeMessage,
} from './protocol.ts'

interface DrawParams {
  language?: string
  name?: string
  text?: string
  theme?: string
}

/** Messages from editors that need no action. */
const IGNORED_METHODS = new Set([
  'shutdown',
  'initialized',
  '$/cancelRequest',
  '$/setTrace',
  'page/showInLivePage',
  'textDocument/didSave',
  'workspace/didChangeConfiguration',
  'workspace/didChangeWatchedFiles',
])

interface ShowInLivePageParams {
  textDocument: { uri: string }
  topLine: number
  cursorLine: number
}

export interface EditorOptions {
  /** Without them, there is no live page. */
  livePageFolders?: LivePageFolders
}

/** Runs until the editor closes the connection. */
export async function serveEditor(input: Readable, output: Writable, options: EditorOptions = {}) {
  const server = new LanguageServer(output, options)
  try {
    await answerMessages(server, input, output)
  } finally {
    server.stop()
  }
}

async function answerMessages(server: LanguageServer, input: Readable, output: Writable) {
  for await (const { id, method, params } of readMessages(input)) {
    if (method === undefined) continue // a response to the server
    if (method === 'exit') return
    const answer = await answerMessage(server, method, params)
    const isNotification = id === undefined
    if (!isNotification) writeMessage(output, { id, ...answer })
  }
}

async function answerMessage(server: LanguageServer, method: string, params: unknown) {
  try {
    const result = await server.handle(method, params)
    if (result === undefined && !IGNORED_METHODS.has(method)) {
      return { error: { code: METHOD_NOT_FOUND, message: `there is no method ${method}` } }
    }
    return { result: result ?? null }
  } catch (error) {
    // Editors show stderr in their log.
    console.error(error)
    return { error: { code: INTERNAL_ERROR, message: (error as Error).message } }
  }
}

class LanguageServer {
  /** The folder that is open in the editor. */
  private root: string | undefined
  /** The text of each open page, by URI. */
  private readonly openTexts = new Map<string, string>()

  private readonly livePage: LivePageServer | undefined
  private requestCount = 0

  constructor(private readonly output: Writable, { livePageFolders }: EditorOptions) {
    if (livePageFolders) this.livePage = new LivePageServer(livePageFolders, (target) => this.showDocument(target))
  }

  stop() {
    this.livePage?.stop()
  }

  /** Returns undefined when there is nothing to answer. */
  async handle(method: string, params: unknown): Promise<unknown> {
    if (method === 'initialize') return this.initialize(params as { rootUri?: string | null })
    if (method === 'page/draw') return drawCodeBlock(params as DrawParams)
    if (method === 'page/startLivePage') return this.startLivePage()
    if (!/^(textDocument|page)\//.test(method)) return undefined

    const { textDocument, position, contentChanges } = params as DocumentParams
    const { uri } = textDocument
    const text = this.openTexts.get(uri) ?? ''
    switch (method) {
      case 'textDocument/didOpen':
        return this.updateText(uri, textDocument.text ?? '')
      case 'textDocument/didChange':
        return this.updateText(uri, contentChanges?.at(-1)?.text ?? text)
      case 'textDocument/didClose':
        this.openTexts.delete(uri)
        return undefined
      case 'textDocument/completion':
        return complete(text, position!, getPathOfUri(uri) ?? '', this.root)
      case 'textDocument/documentLink':
        return getDocumentLinks(text, uri)
      case 'page/read':
        return this.readPage(text, uri)
      case 'page/showInLivePage':
        return this.showInLivePage(params as ShowInLivePageParams)
    }
    return undefined
  }

  private initialize({ rootUri }: { rootUri?: string | null }) {
    this.root = getPathOfUri(rootUri)
    return {
      capabilities: {
        textDocumentSync: SYNC_FULL_TEXT,
        completionProvider: { triggerCharacters: [':', '(', '/', '['] },
        documentLinkProvider: {},
        // Not part of the protocol: the languages that page/draw supports.
        experimental: { drawings: getDrawings().map(({ name }) => name) },
      },
    }
  }

  private updateText(uri: string, text: string) {
    this.openTexts.set(uri, text)
    this.livePage?.updateText(uri, text)
    const page = parsePage(text)
    const lines = text.split('\n')
    const problems = [...getProblems(page), ...findLinkProblems(page, getPathOfUri(uri), this.root)]
    const diagnostics = problems.map((problem): Diagnostic => {
      const line = Math.min(Math.max(problem.line, 1), lines.length) - 1
      return {
        range: { start: { line, character: 0 }, end: { line, character: lines[line]!.length } },
        severity: SEVERITY_WARNING,
        source: 'page',
        message: problem.message,
      }
    })
    writeMessage(this.output, { method: 'textDocument/publishDiagnostics', params: { uri, diagnostics } })
  }

  private async startLivePage() {
    if (!this.livePage) throw new Error("the live page isn't available")
    return { address: await this.livePage.start() }
  }

  private showInLivePage({ textDocument: { uri }, topLine, cursorLine }: ShowInLivePageParams) {
    const text = this.openTexts.get(uri)
    const file = getPathOfUri(uri)
    if (text === undefined || file === undefined) return
    const location = findPageLocation(file, this.root)
    this.livePage?.show({ uri, text, location }, { topLine: topLine + 1, cursorLine: cursorLine + 1 })
  }

  private showDocument({ uri, line, isExternal }: EditorTarget) {
    const position = { line: (line ?? 1) - 1, character: 0 }
    const selection = line === undefined ? undefined : { start: position, end: position }
    this.requestCount++
    const params = { uri, external: isExternal, takeFocus: true, selection }
    writeMessage(this.output, { id: `live-page-${this.requestCount}`, method: 'window/showDocument', params })
  }

  private readPage(text: string, uri: string) {
    const page = parsePage(text)
    return {
      stretches: getSyntaxRanges(page),
      tables: getTableLayouts(page),
      info: getPageInfo(page, getPagePath(getPathOfUri(uri) ?? '', this.root)),
    }
  }
}

/** Lists links that lead nowhere. Links on an unsaved page can't be resolved. */
function findLinkProblems(page: Page, file: string | undefined, root: string | undefined): PageProblem[] {
  if (file === undefined) return []
  const { folder, path: pagePath } = findPageLocation(file, root)
  const headingIds = getHeadingIds(page)
  const linkablePages: LinkablePages = {
    hasFolder: (path) => statSync(join(folder, path), { throwIfNoEntry: false })?.isDirectory() ?? false,
    hasPageOrFile: (path) => statSync(join(folder, path), { throwIfNoEntry: false })?.isFile() ?? false,
    getHeadingIds: (path) => (path === pagePath ? headingIds : undefined),
  }
  return getLinks(page, pagePath).flatMap((link) => {
    const message = checkLink(link, pagePath, linkablePages)
    return message ? [{ line: link.line, message }] : []
  })
}

function getDocumentLinks(text: string, uri: string): DocumentLink[] {
  const getPosition = createPositionFinder(text)
  return getSyntaxRanges(parsePage(text))
    .filter(({ kind, name = '' }) => (kind === 'link' || kind === 'image') && isSafeAddress(name))
    .map(({ from, to, name = '' }) => ({
      range: { start: getPosition(from), end: getPosition(to) },
      target: getLinkTarget(uri, name),
    }))
}

function createPositionFinder(text: string) {
  const lineStarts = [0, ...Array.from(text.matchAll(/\n/g), (lineBreak) => lineBreak.index + 1)]
  return (offset: number): Position => {
    const line = lineStarts.findLastIndex((start) => start <= offset)
    return { line, character: offset - lineStarts[line]! }
  }
}

/** Addresses of websites and headings stay as they are. */
function getLinkTarget(uri: string, address: string) {
  const file = getPathOfUri(uri)
  if (file === undefined || address.startsWith('#') || hasScheme(address)) return address
  return getUriOfPath(join(dirname(file), decodePath(address.replace(/[?#].*$/s, ''))))
}

/** Missing fields give an empty block. */
function drawCodeBlock({ language = '', name = '', text = '', theme }: DrawParams) {
  return drawPicture({ language, name, text }, theme === 'dark' ? 'dark' : 'light')
}
