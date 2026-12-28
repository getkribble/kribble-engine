import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { expect, test, vi } from 'vitest'
import { serveEditor } from '../../src/language-server/language-server.ts'
import { type Message, readMessages, writeMessage } from '../../src/language-server/protocol.ts'
import { createTempFolder } from '../temp-folder.ts'
import '../sample-blocks.ts'

async function talk(messages: Message[]) {
  const input = new PassThrough()
  const output = new PassThrough()
  for (const message of messages) writeMessage(input, message)
  input.end()
  await serveEditor(input, output)
  output.end()
  const replies: Message[] = []
  for await (const reply of readMessages(output)) replies.push(reply)
  return replies
}

test('an editor opens a page with problems in it, and asks for more', async () => {
  const root = await createTempFolder({ 'index.md': '', 'guides/quests.md': 'x' })
  const uri = pathToFileURL(join(root, 'index.md')).href
  const text = '[a](guides/quests.md) [b](gone.md) [ő](https://example.com)\n:::chapters\n[c]('
  const textDocument = { uri, text }

  const replies = await talk([
    { id: 1, method: 'initialize', params: { rootUri: pathToFileURL(root).href } },
    { method: 'textDocument/didOpen', params: { textDocument } },
    { id: 2, method: 'textDocument/completion', params: { textDocument, position: { line: 1, character: 3 } } },
    { id: 3, method: 'textDocument/completion', params: { textDocument, position: { line: 2, character: 4 } } },
    { id: 4, method: 'textDocument/documentLink', params: { textDocument } },
    { id: 5, method: 'page/draw', params: { language: 'square', text: '7', theme: 'dark' } },
    { id: 6, method: 'page/read', params: { textDocument } },
    { id: 7, method: 'no/such' },
    { id: 8, method: 'shutdown' },
    { method: 'exit' },
  ])
  const byId = new Map(replies.map((reply) => [reply.id, reply]))

  expect(byId.get(1)!.result).toMatchObject({ capabilities: { experimental: { drawings: ['square'] } } })
  const { diagnostics } = replies.find((reply) => reply.id === undefined)!.params as { diagnostics: object[] }
  expect(diagnostics).toContainEqual(expect.objectContaining({ message: 'There is nothing at gone.md.' }))
  expect(diagnostics).toContainEqual({
    range: { start: { line: 1, character: 0 }, end: { line: 1, character: 11 } },
    severity: 2,
    source: 'page',
    message: expect.stringContaining('never closed') as string,
  })
  expect(byId.get(2)!.result).toContainEqual(expect.objectContaining({ label: 'box', insertText: 'box\n$0\n:::' }))
  expect(byId.get(3)!.result).toEqual([
    {
      label: 'guides/quests.md',
      kind: 17,
      filterText: 'guides/quests.md',
      textEdit: {
        range: { start: { line: 2, character: 4 }, end: { line: 2, character: 4 } },
        newText: 'guides/quests.md',
      },
    },
  ])
  expect(byId.get(4)!.result).toMatchObject([
    { target: pathToFileURL(join(root, 'guides/quests.md')).href, range: { start: { line: 0, character: 0 } } },
    { target: pathToFileURL(join(root, 'gone.md')).href },
    { target: 'https://example.com', range: { end: { line: 0, character: 59 } } },
  ])
  expect(byId.get(5)!.result).toMatchObject({ svg: expect.stringMatching(/^<svg/) as string })
  expect(byId.get(6)!.result).toMatchObject({ stretches: expect.anything() as unknown, info: { title: 'index' } })
  expect(byId.get(7)!.error).toEqual({ code: -32601, message: 'there is no method no/such' })
  expect(byId.get(8)!.result).toBeNull()
})

test('links that run something are not clickable', async () => {
  const text = '[a](command:workbench.action.terminal.new) [b](javascript:x) [c](vscode://x) [d](https://example.com)'
  const textDocument = { uri: 'file:///a.md', text }
  const replies = await talk([
    { id: 1, method: 'initialize', params: {} },
    { method: 'textDocument/didOpen', params: { textDocument } },
    { id: 2, method: 'textDocument/documentLink', params: { textDocument } },
  ])
  const links = replies.find((reply) => reply.id === 2)!.result as { target: string }[]
  expect(links.map(({ target }) => target)).toEqual(['https://example.com'])
})

test('names with spaces and links to other folders work', async () => {
  const root = await createTempFolder({ 'guides/First steps.md': '', 'a b.md': '' })
  const uri = pathToFileURL(join(root, 'guides/First steps.md')).href
  const text = '[a](<../a b.md>) [b](../a%20b.md) [c](../) [d](../gone/)\n[e](<>'
  const textDocument = { uri, text }
  const replies = await talk([
    { id: 1, method: 'initialize', params: { rootUri: pathToFileURL(root).href } },
    { method: 'textDocument/didOpen', params: { textDocument } },
    { id: 2, method: 'textDocument/documentLink', params: { textDocument } },
    { id: 3, method: 'textDocument/completion', params: { textDocument, position: { line: 1, character: 5 } } },
  ])
  const diagnostics = replies.find((reply) => reply.id === undefined)!.params
  expect(diagnostics).toMatchObject({ diagnostics: [{ message: expect.stringContaining('its name') as string }, { message: 'There is no folder gone.' }] })
  const target = pathToFileURL(join(root, 'a b.md')).href
  expect(replies.find((reply) => reply.id === 2)!.result).toMatchObject([{ target }, { target }, {}, {}])
  expect(replies.find((reply) => reply.id === 3)!.result).toMatchObject([
    { filterText: '<../a b.md', textEdit: { newText: '<../a b.md>', range: { start: { character: 4 }, end: { character: 6 } } } },
  ])
})

test('messages can arrive in pieces', async () => {
  const input = new PassThrough()
  const whole = new PassThrough()
  writeMessage(whole, { id: 1, method: 'ő' })
  writeMessage(whole, { id: 2, method: 'b' })
  whole.end()
  for await (const chunk of whole) {
    for (const byte of chunk as Buffer) input.write(Buffer.from([byte]))
  }
  input.end()
  const ids: unknown[] = []
  for await (const message of readMessages(input)) ids.push([message.id, message.method])
  expect(ids).toEqual([[1, 'ő'], [2, 'b']])
})

test('a request that fails gets an error, and the next one its answer', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const replies = await talk([
    { id: 1, method: 'page/read', params: {} },
    { id: 2, method: 'page/draw', params: { language: 'square', text: '7' } },
  ])
  expect(replies).toMatchObject([{ id: 1, error: { code: -32603 } }, { id: 2, result: { height: 7 } }])
  expect(log).toHaveBeenCalledOnce()
  log.mockRestore()
})
