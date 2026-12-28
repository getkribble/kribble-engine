// Kribble's own rules for links. Lezer's rules take every [text] for a link, because they don't know which names are
// defined. [see [1]](address) then isn't a link, because links can't be nested.

import type { DelimiterType, Element, InlineContext, MarkdownConfig } from '@lezer/markdown'
import { measureBareAddress } from './bare-addresses.ts'

/** Without a limit, each [a]( would search the whole rest of the text for its end. */
const MAX_BRACKET_DEPTH = 32

/** The addresses of definitions such as [name]: address, by name. */
export type Definitions = ReadonlyMap<string, string>

// The parser passes characters as codes.
const OPENING_BRACKET = '['.charCodeAt(0)
const CLOSING_BRACKET = ']'.charCodeAt(0)
const EXCLAMATION_MARK = '!'.charCodeAt(0)

/** An unclosed [ or ![. */
interface OpenBracket {
  /** Lezer finds a bracket by its type, so each has its own. */
  type: DelimiterType
  from: number
  to: number
  isImage: boolean
  /** False around a complete link. */
  canBeLink: boolean
}

export function createLinkSyntax(definitions: Definitions): MarkdownConfig {
  const openBrackets = new WeakMap<InlineContext, OpenBracket[]>()

  function getOpenBrackets(context: InlineContext) {
    const brackets = openBrackets.get(context) ?? []
    openBrackets.set(context, brackets)
    return brackets
  }

  function openBracket(context: InlineContext, from: number, isImage: boolean) {
    const bracket = { type: {}, from, to: from + (isImage ? 2 : 1), isImage, canBeLink: true }
    getOpenBrackets(context).push(bracket)
    return context.addDelimiter(bracket.type, from, bracket.to, true, false)
  }

  function closeBracket(context: InlineContext, position: number) {
    const brackets = getOpenBrackets(context)
    const bracket = brackets.pop()
    if (!bracket?.canBeLink) return -1
    const target = readTarget(context, bracket, position + 1, definitions)
    if (!target) return -1

    const end = target.at(-1)?.to ?? position + 1
    const text = context.takeContent(context.findOpeningDelimiter(bracket.type)!)
    const opening = context.elt('LinkMark', bracket.from, bracket.to)
    const closing = context.elt('LinkMark', position, position + 1)
    if (!bracket.isImage) brackets.filter(({ isImage }) => !isImage).forEach((outer) => (outer.canBeLink = false))
    const name = bracket.isImage ? 'Image' : 'Link'
    return context.addElement(context.elt(name, bracket.from, end, [opening, ...text, closing, ...target]))
  }

  return {
    remove: ['Link', 'Image', 'LinkEnd'],
    parseInline: [
      {
        name: 'Brackets',
        before: 'Emphasis',
        parse(context, next, position) {
          if (next === OPENING_BRACKET) return openBracket(context, position, false)
          if (next === CLOSING_BRACKET) return closeBracket(context, position)
          const isImage = next === EXCLAMATION_MARK && context.char(position + 1) === OPENING_BRACKET
          return isImage ? openBracket(context, position, true) : -1
        },
      },
      {
        name: 'BareAddress',
        parse(context, _, position) {
          const length = measureBareAddress(context, position)
          if (length === 0 || getOpenBrackets(context).length > 0) return -1
          return context.addElement(context.elt('URL', position, position + length))
        },
      },
    ],
  }
}

/** Reads the part after the text: (address "title"), [name], or nothing when the text is the name. */
function readTarget(context: InlineContext, bracket: OpenBracket, position: number, definitions: Definitions) {
  const target = readAddressAndTitle(context, position)
  if (target) return target

  const label = matchAt(/\[(?:[^[\]\\]|\\.)*\]/sy, context, position)
  const hasName = label !== undefined && label !== '[]'
  const name = hasName ? label : context.slice(bracket.to - 1, position)
  if (!definitions.has(normalizeLabel(name))) return undefined
  return label === undefined ? [] : [context.elt('LinkLabel', position, position + label.length)]
}

function readAddressAndTitle(context: InlineContext, position: number): Element[] | undefined {
  if (context.slice(position, position + 1) !== '(') return undefined
  const parts = [context.elt('LinkMark', position, position + 1)]

  let end = context.skipSpace(position + 1)
  const address = matchAddress(context, end)
  if (address) {
    parts.push(context.elt('URL', end, end + address.length))
    end += address.length
    const titleStart = context.skipSpace(end)
    const title = titleStart > end && matchAt(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\)/sy, context, titleStart)
    if (title) end = titleStart + title.length
    end = context.skipSpace(end)
  }

  if (context.slice(end, end + 1) !== ')') return undefined
  parts.push(context.elt('LinkMark', end, end + 1))
  return parts
}

/** Brackets in an address have to be balanced, unless it is in <>. */
function matchAddress(context: InlineContext, position: number) {
  if (context.slice(position, position + 1) === '<') return matchAt(/<(?:[^<>\n\\]|\\.)*>/y, context, position)

  const { text } = context
  const start = position - context.offset
  let end = start
  let depth = 0
  for (; end < text.length && !isSpace(text[end]!); end++) {
    if (text[end] === '\\' && end + 1 < text.length && !isSpace(text[end + 1]!)) end++
    else if (text[end] === '(' && ++depth > MAX_BRACKET_DEPTH) return undefined
    else if (text[end] === ')' && depth-- === 0) break
  }
  return depth <= 0 ? text.slice(start, end) : undefined
}

function isSpace(character: string) {
  return ' \t\r\n'.includes(character)
}

/** `pattern` has to be sticky. */
function matchAt(pattern: RegExp, context: InlineContext, position: number): string | undefined {
  pattern.lastIndex = position - context.offset
  return pattern.exec(context.text)?.[0]
}

/** Names, with their brackets, are the same when they differ only in case and spaces. */
export function normalizeLabel(label: string) {
  return label.slice(1, -1).trim().replace(/\s+/g, ' ').toLowerCase().toUpperCase()
}
