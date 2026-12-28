// Serves the live page: a preview of the page in the editor, to this computer only. The script ../page-ui/live-page.ts
// runs in it.
//
//   GET  /<secret>/               the web page; ?theme=dark for a dark one
//   GET  /<secret>/events         the content, and the place in it, whenever they change
//   GET  /<secret>/look/…         the styles, script and fonts of the page
//   GET  /<secret>/blocks/…       the files of added blocks
//   GET  /<secret>/files/…        pictures and videos beside the page
//   POST /<secret>/open           {line} or {href}: what the reader wants to see in the editor
//
// Other websites can send requests to this computer too, so all addresses contain a secret.

import { randomBytes } from 'node:crypto'
import { createReadStream, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { json as readJson } from 'node:stream/consumers'
import { type AddedBlockFiles, findAddedBlocks } from '../blocks/added-blocks.ts'
import { escapeHtml } from '../escape-html.ts'
import { getUriOfPath, isInFolder, type PageLocation } from '../language-server/files.ts'
import { decodePath, findFolderPage, hasScheme, isPagePath, isSafeAddress, resolveLink } from '../page/addresses.ts'
import { loadCodeLanguages } from '../page/code-colours.ts'
import { renderHtml } from '../page/html.ts'
import { getPageInfo } from '../page/info.ts'
import { parsePage } from '../page/page.ts'

export interface LivePageFolders {
  /** Has live-page.js, live-page.css and their files. */
  look: string
  addedBlocks?: string
}

export interface OpenPage {
  uri: string
  text: string
  location: PageLocation
}

/** The position in the editor. Lines count from 1. */
export interface Place {
  topLine: number
  cursorLine: number
}

export interface EditorTarget {
  uri: string
  line?: number
  /** For websites, which open in the browser. */
  isExternal?: boolean
}

const FILES = 'files/'

const LOOK_TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
}

/** Other files are refused, so that the rest of the folder stays private. */
const MEDIA_TYPES: Record<string, string> = {
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
}

const PAGE_POLICY = [
  "default-src 'self'",
  "img-src 'self' data: http: https:",
  "media-src 'self' http: https:",
  'frame-src https:',
  "style-src 'self' 'unsafe-inline'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

/** An SVG that is opened by itself could run scripts. */
const MEDIA_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox"

export class LivePageServer {
  private readonly secret = randomBytes(16).toString('hex')
  private readonly http = createServer((request, response) => void this.answer(request, response))
  /** Connections of the browsers that show the page. */
  private readonly viewers = new Set<ServerResponse>()
  private address: Promise<string> | undefined
  private page: OpenPage | undefined
  private place: Place = { topLine: 1, cursorLine: 1 }

  constructor(
    private readonly folders: LivePageFolders,
    private readonly openInEditor: (target: EditorTarget) => void,
  ) {}

  /** Returns the address of the page. The first call starts the server. */
  start() {
    this.address ??= new Promise((resolve, reject) => {
      this.http.once('error', reject)
      this.http.listen(0, '127.0.0.1', () => {
        const { port } = this.http.address() as AddressInfo
        resolve(`http://127.0.0.1:${port}/${this.secret}/`)
      })
    })
    return this.address
  }

  stop() {
    this.http.close()
    this.http.closeAllConnections()
  }

  show(page: OpenPage, place: Place) {
    this.place = place
    this.send('place', place)
    if (page.uri !== this.page?.uri) this.update(page)
  }

  /** Ignores other pages. */
  updateText(uri: string, text: string) {
    if (this.page?.uri === uri) this.update({ ...this.page, text })
  }

  private update(page: OpenPage) {
    this.page = page
    if (this.viewers.size > 0) void this.sendContent(page)
  }

  private async sendContent(page: OpenPage) {
    const parsedPage = parsePage(page.text)
    await loadCodeLanguages(parsedPage)
    if (page !== this.page) return // a newer text was received

    // Clicks on links are sent to the server, so links can use the same addresses as pictures.
    const getAddress = (path: string) => FILES + path
    const html = renderHtml(parsedPage, {
      path: page.location.path,
      getPageAddress: getAddress,
      getFileAddress: getAddress,
      hasLineMarks: true,
    })
    this.send('content', { uri: page.uri, html })
  }

  private send(event: 'content' | 'place', data: object) {
    for (const viewer of this.viewers) viewer.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  }

  // ---- requests ----

  private async answer(request: IncomingMessage, response: ServerResponse) {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      const { pathname, searchParams } = new URL(request.url!, 'http://localhost')
      const [, secret, kind, ...rest] = decodePath(pathname).split('/')
      const path = rest.join('/')
      const route = secret === this.secret ? `${request.method} ${kind}` : ''
      switch (route) {
        case 'GET ':
          return await this.sendWebPage(response, searchParams.get('theme') === 'dark')
        case 'GET events':
          return this.addViewer(response)
        case 'GET look':
          return sendFile(response, this.folders.look, path, LOOK_TYPES)
        case 'GET blocks':
          return sendFile(response, this.folders.addedBlocks, path, LOOK_TYPES)
        case 'GET files':
          response.setHeader('Content-Security-Policy', MEDIA_POLICY)
          return sendFile(response, this.page?.location.folder, path, MEDIA_TYPES)
        case 'POST open':
          await this.open((await readJson(request)) as { line?: number; href?: string })
          response.writeHead(204).end()
          return
      }
      response.writeHead(404).end()
    } catch (error) {
      console.error(error)
      if (!response.headersSent) response.writeHead(500)
      response.end()
    }
  }

  private async sendWebPage(response: ServerResponse, isDark: boolean) {
    const { addedBlocks: folder } = this.folders
    const addedBlocks = folder ? await findAddedBlocks(folder) : []
    response.setHeader('Content-Security-Policy', PAGE_POLICY)
    response.setHeader('Content-Type', 'text/html; charset=utf-8')
    response.end(writeWebPage(addedBlocks, isDark))
  }

  private addViewer(response: ServerResponse) {
    response.writeHead(200, { 'Content-Type': 'text/event-stream' })
    response.flushHeaders()
    this.viewers.add(response)
    response.on('close', () => this.viewers.delete(response))
    this.send('place', this.place)
    if (this.page) void this.sendContent(this.page)
  }

  // ---- back to the editor ----

  private async open({ line, href = '' }: { line?: number; href?: string }) {
    if (!this.page) return
    if (line !== undefined) {
      this.openInEditor({ uri: this.page.uri, line })
      return
    }
    if (!href.startsWith(FILES)) {
      if (hasScheme(href) && isSafeAddress(href)) this.openInEditor({ uri: href, isExternal: true })
      return
    }

    const target = resolveLink('', href.slice(FILES.length))
    const path = target && findFile(this.page.location.folder, target.path)
    if (path === undefined) return // the editor has a warning at this link
    const file = join(this.page.location.folder, path)
    const headingLine = target?.headingId && isPagePath(path) ? await findHeadingLine(file, target.headingId) : undefined
    this.openInEditor({ uri: getUriOfPath(file), line: headingLine })
  }
}

function writeWebPage(addedBlocks: AddedBlockFiles[], isDark: boolean) {
  const styles = addedBlocks.flatMap((block) => block.styles ?? [])
  const behaviours = addedBlocks.flatMap((block) => block.behaviour ?? [])
  const styleLinks = styles.map((path) => `<link rel="stylesheet" href="blocks/${escapeHtml(encodeURI(path))}">`)
  return `<!doctype html>
<html lang="en"${isDark ? ' class="dark"' : ''}>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Live page</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="look/live-page.css">
${styleLinks.join('\n')}
<script type="module" src="look/live-page.js"></script>
<div class="page" data-behaviours="${escapeHtml(JSON.stringify(behaviours))}"></div>
</html>
`
}

function sendFile(response: ServerResponse, folder: string | undefined, path: string, types: Record<string, string>) {
  const type = types[extname(path).toLowerCase()]
  const file = folder === undefined ? undefined : join(folder, path)
  if (!type || !file || !isInFolder(file, folder!) || !isFile(file)) {
    response.writeHead(404).end()
    return
  }
  response.setHeader('Content-Type', type)
  createReadStream(file).on('error', () => response.destroy()).pipe(response)
}

function isFile(file: string) {
  return statSync(file, { throwIfNoEntry: false })?.isFile() ?? false
}

/** For a folder, returns its own page. */
function findFile(folder: string, path: string) {
  const hasFile = (path: string) => isFile(join(folder, path))
  return hasFile(path) ? path : findFolderPage(path, hasFile)
}

async function findHeadingLine(file: string, id: string) {
  const { headings } = getPageInfo(parsePage(await readFile(file, 'utf8')), file)
  return headings.find((heading) => heading.id === id)?.line
}
