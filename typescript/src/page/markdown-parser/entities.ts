// Characters that are written as a code: &amp;, &#169; and &#xA9;.

import { characterEntities } from 'character-entities'

const REPLACEMENT_CHARACTER = '\uFFFD'
const HIGHEST_CODE_POINT = 0x10ffff
const CARRIAGE_RETURN = 13

/** Undefined for an unknown code. */
export function decodeEntity(code: string): string | undefined {
  const number = /^&#(?:x([0-9a-f]{1,6})|([0-9]{1,7}));$/i.exec(code)
  if (number) return decodeCodePoint(number[1] ? Number.parseInt(number[1], 16) : Number(number[2]))

  const name = code.slice(1, -1)
  return Object.hasOwn(characterEntities, name) ? characterEntities[name] : undefined
}

function decodeCodePoint(codePoint: number) {
  if (codePoint === CARRIAGE_RETURN) return '\n'
  const isSurrogate = codePoint >= 0xd800 && codePoint <= 0xdfff
  const isValid = codePoint > 0 && codePoint <= HIGHEST_CODE_POINT && !isSurrogate
  return isValid ? String.fromCodePoint(codePoint) : REPLACEMENT_CHARACTER
}
