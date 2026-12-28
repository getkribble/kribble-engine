import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { expect, onTestFinished, test } from 'vitest'
import { serveEditor } from '../../src/language-server/language-server.ts'
import { type Message, readMessages, writeMessage } from '../../src/language-server/protocol.ts'
import { createTempFolder } from '../temp-folder.ts'
import '../sample-blocks.ts'

const PAGE_TEXT = '# Quests\n\n![map](../map.png) [other](other.md#second) [site](https://example.com/a)\n'

async function startLivePage() {
  const root = await createTempFolder({
    'pages/guides/quests.md': PAGE_TEXT,
    'pages/guides/other.md': '# Other\n\ntext\n\n## Second\n',
    'pages/map.png': 'a map',
    'pages/notes.txt': 'private',
    'secret.png': 'outside',
    'look/live-page.js': 'script',
    'blocks/price/block.js': '',
    'blocks/price/styles.css': '.price {}',
    'blocks/price/behaviour.js': 'export default {}',
  })
  const input = new PassThrough()
  const output = new PassThrough()
  const livePageFolders = { look: join(root, 'look'), addedBlocks: join(root, 'blocks') }
  const end = serveEditor(input, output, { livePageFolders })
  onTestFinished(async () => {
    input.end()
    await end
  })

  const messages = readMessages(output)
  const uri = pathToFileURL(join(root, 'pages/guides/quests.md')).href
  const send = (message: Message) => writeMessage(input, message)
  const receive = async (isWanted: (message: Message) => boolean) => {
    while (true) {
      const { value } = await messages.next()
      if (isWanted(value as Message)) return value as Message
    }
  }

  send({ id: 1, method: 'initialize', params: { rootUri: pathToFileURL(join(root, 'pages')).href } })
  send({ method: 'textDocument/didOpen', params: { textDocument: { uri, text: PAGE_TEXT } } })
  send({ id: 2, method: 'page/startLivePage' })
  const { address } = (await receive((message) => message.id === 2)).result as { address: string }
  const open = (target: object) => fetch(`${address}open`, { method: 'POST', body: JSON.stringify(target) })
  const receiveShowDocument = async () => (await receive(({ method }) => method === 'window/showDocument')).params
  return { root, uri, address, send, open, receiveShowDocument }
}

async function* readEvents(address: string) {
  const response = await fetch(`${address}events`)
  let received = ''
  for await (const text of response.body!.pipeThrough(new TextDecoderStream())) {
    received += text
    const events = received.split('\n\n')
    received = events.pop()!
    for (const event of events) {
      const [, name, data] = /^event: (\w+)\ndata: (.*)$/.exec(event)!
      yield { name, data: JSON.parse(data!) as { uri?: string; html?: string; topLine?: number; cursorLine?: number } }
    }
  }
}

test('the live page follows the editor', async () => {
  const { uri, address, send } = await startLivePage()
  const events = readEvents(address)
  await events.next()

  send({ method: 'page/showInLivePage', params: { textDocument: { uri }, topLine: 0, cursorLine: 2 } })
  expect((await events.next()).value).toEqual({ name: 'place', data: { topLine: 1, cursorLine: 3 } })
  const { name, data } = (await events.next()).value!
  expect(name).toBe('content')
  expect(data.html).toContain('<h1 id="quests" data-line="1">Quests</h1>')
  expect(data.html).toContain('src="files/map.png"')
  expect(data.html).toContain('href="files/guides/other.md#second"')

  send({ method: 'textDocument/didChange', params: { textDocument: { uri }, contentChanges: [{ text: 'new' }] } })
  expect((await events.next()).value!.data).toEqual({ uri, html: '<p data-line="1">new</p>' })
  await events.return(undefined)
})

test('a click in the live page opens the text, another page or a website', async () => {
  const { root, uri, send, open, receiveShowDocument } = await startLivePage()
  send({ method: 'page/showInLivePage', params: { textDocument: { uri }, topLine: 0, cursorLine: 0 } })
  const other = pathToFileURL(join(root, 'pages/guides/other.md')).href
  const getSelection = (line: number) => ({ start: { line, character: 0 }, end: { line, character: 0 } })

  // Polls until the page is there.
  await expect.poll(async () => (await open({ line: 3 })).status).toBe(204)
  expect(await receiveShowDocument()).toMatchObject({ uri, takeFocus: true, selection: getSelection(2) })
  await open({ href: 'files/guides/other.md#second' })
  expect(await receiveShowDocument()).toMatchObject({ uri: other, selection: getSelection(4) })
  await open({ href: 'javascript:alert(1)' })
  await open({ href: 'files/gone.md' })
  await open({ href: 'files/../secret.png' })
  await open({ href: 'https://example.com/a' })
  expect(await receiveShowDocument()).toMatchObject({ uri: 'https://example.com/a', external: true })
})

test('it serves only what a page shows, and only to those who know the address', async () => {
  const { uri, address, send } = await startLivePage()
  send({ method: 'page/showInLivePage', params: { textDocument: { uri }, topLine: 0, cursorLine: 0 } })
  const getStatus = async (path: string) => (await fetch(new URL(path, address))).status

  await expect.poll(() => getStatus('files/map.png')).toBe(200)
  expect(await getStatus('files/notes.txt')).toBe(404)
  expect(await getStatus('files/guides/quests.md')).toBe(404)
  expect(await getStatus('files/%2e%2e%2fsecret.png')).toBe(404)
  expect(await getStatus('files/..%5csecret.png')).toBe(404)
  expect(await getStatus('look/live-page.js')).toBe(200)
  expect(await getStatus('blocks/price/behaviour.js')).toBe(200)
  expect(await getStatus('/')).toBe(404)
  expect(await getStatus('/files/map.png')).toBe(404)
  expect(await getStatus(`/${'0'.repeat(32)}/files/map.png`)).toBe(404)

  const page = await (await fetch(`${address}?theme=dark`)).text()
  expect(page).toContain('<html lang="en" class="dark">')
  expect(page).toContain('href="blocks/price/styles.css"')
  expect(page).toContain('price/behaviour.js')
})

test('a program without a live page says so', async () => {
  const input = new PassThrough()
  const output = new PassThrough()
  writeMessage(input, { id: 1, method: 'page/startLivePage' })
  writeMessage(input, { id: 'answer', result: { success: true } })
  input.end()
  await serveEditor(input, output)
  output.end()
  const replies: Message[] = []
  for await (const reply of readMessages(output)) replies.push(reply)
  expect(replies).toMatchObject([{ id: 1, error: { message: "the live page isn't available" } }])
})
