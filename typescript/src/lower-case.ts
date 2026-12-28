/**
 * Lowercases letter by letter. toLowerCase on a whole text looks at the neighbours of a few letters, such as the Greek
 * sigma, which would change existing addresses.
 */
export function lowerEachLetter(text: string) {
  return Array.from(text, (letter) => letter.toLowerCase()).join('')
}
