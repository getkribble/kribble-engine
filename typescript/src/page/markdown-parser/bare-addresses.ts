// Web and email addresses without markup become links, as on GitHub.

import type { InlineContext } from '@lezer/markdown'

const WEB_ADDRESS = /(?:https?:\/\/|www\.)[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:[/?#][^\s<]*)?/iy
const EMAIL_ADDRESS = /(?:mailto:)?[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]+/iy

/** Returns the length of the address, or 0. Addresses start only after a space or one of a few marks. */
export function measureBareAddress(context: InlineContext, position: number) {
  const { text, offset } = context
  const start = position - offset
  if (start > 0 && !' \n\t*_~('.includes(text[start - 1]!)) return 0

  WEB_ADDRESS.lastIndex = start
  const webAddress = WEB_ADDRESS.exec(text)?.[0]
  if (webAddress) return withoutSentenceEnd(webAddress).length
  EMAIL_ADDRESS.lastIndex = start
  return EMAIL_ADDRESS.exec(text)?.[0].length ?? 0
}

/** Removes what belongs to the sentence: a full stop, or a closing bracket without an opening one. */
function withoutSentenceEnd(address: string): string {
  const shorter = address.replace(/(?:[?!.,:*_~'"\\]|&[a-z0-9]+;)$/i, '')
  if (shorter !== address) return withoutSentenceEnd(shorter)
  const hasExtraBracket = address.endsWith(')') && address.split(')').length > address.split('(').length
  return hasExtraBracket ? withoutSentenceEnd(address.slice(0, -1)) : address
}
