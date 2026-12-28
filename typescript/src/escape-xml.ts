import { escapeHtml } from './escape-html.ts'

/** Removes the characters that XML can't have. */
export function escapeXml(text: string) {
  return escapeHtml(text.toWellFormed().replace(/[\0-\x08\x0b-\x1f\ufffd\ufffe\uffff]/g, ''))
}
