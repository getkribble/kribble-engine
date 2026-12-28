// The parts of the Language Server Protocol that Kribble uses:
// https://microsoft.github.io/language-server-protocol

import type { Readable, Writable } from 'node:stream'

/** A request, a response or a notification. */
export interface Message {
  /** Not in notifications. */
  id?: number | string
  method?: string
  params?: unknown
  result?: unknown
  error?: { code: number; message: string }
}

export const METHOD_NOT_FOUND = -32601
export const INTERNAL_ERROR = -32603
export const SYNC_FULL_TEXT = 1
export const SEVERITY_WARNING = 2
export const COMPLETION_SNIPPET = 15
export const COMPLETION_FILE = 17
/** Text with placeholders, such as ${1:Title}. */
export const FORMAT_SNIPPET = 2

/** Both count from 0. Characters are UTF-16 units, as in JavaScript. */
export interface Position {
  line: number
  character: number
}

export interface TextRange {
  start: Position
  end: Position
}

/** The parameters of all requests about an open page. Each uses some of them. */
export interface DocumentParams {
  textDocument: { uri: string; text?: string }
  position?: Position
  contentChanges?: { text: string }[]
}

export interface Diagnostic {
  range: TextRange
  severity: number
  source: string
  message: string
}

export interface CompletionItem {
  label: string
  filterText?: string
  kind: number
  insertText?: string
  insertTextFormat?: number
  textEdit?: { range: TextRange; newText: string }
}

export interface DocumentLink {
  range: TextRange
  target: string
}

const HEADER_END = '\r\n\r\n'

export async function* readMessages(input: Readable): AsyncGenerator<Message> {
  let received = Buffer.alloc(0)
  for await (const chunk of input) {
    received = Buffer.concat([received, chunk as Buffer])
    while (true) {
      const headerEnd = received.indexOf(HEADER_END)
      if (headerEnd < 0) break
      const length = /^Content-Length: *(\d+)/im.exec(received.toString('latin1', 0, headerEnd))?.[1]
      if (length === undefined) throw new Error('message without a length')
      const bodyStart = headerEnd + HEADER_END.length
      const bodyEnd = bodyStart + Number(length)
      if (received.length < bodyEnd) break
      yield JSON.parse(received.toString('utf8', bodyStart, bodyEnd)) as Message
      received = received.subarray(bodyEnd)
    }
  }
}

export function writeMessage(output: Writable, message: Message) {
  const body = JSON.stringify({ jsonrpc: '2.0', ...message })
  output.write(`Content-Length: ${Buffer.byteLength(body)}${HEADER_END}${body}`)
}
