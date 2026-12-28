import type { Code } from '../blocks/block.ts'
import { escapeHtml } from '../escape-html.ts'
import { findColouredCode, isLanguageLoaded } from '../highlight/highlight.ts'

/** Attributes for the element around the code, and for the code itself. */
interface CodeMarks {
  block: string
  code: string
}

/** page-ui/page.ts handles its clicks. */
const COPY_BUTTON = '<button type="button" class="copy" aria-label="Copy the code"></button>'

export function renderCodeBlock(code: Code, marks: CodeMarks) {
  const name = code.name ? `<p class="code-name">${escapeHtml(code.name)}</p>` : ''
  // Marks code whose language isn't loaded, for calling renderColouredCode later.
  const language = isLanguageLoaded(code.language) ? '' : ` data-language="${escapeHtml(code.language)}"`
  const text = renderColouredCode(code)
  return `<div class="code"${marks.block}>${COPY_BUTTON}${name}<pre${marks.code}><code${language}>${text}</code></pre></div>`
}

export function renderColouredCode({ language, text }: Pick<Code, 'language' | 'text'>) {
  let html = ''
  let end = 0
  for (const { from, to, class: colourClass } of findColouredCode(language, text)) {
    html += `${escapeHtml(text.slice(end, from))}<span class="${colourClass}">${escapeHtml(text.slice(from, to))}</span>`
    end = to
  }
  return html + escapeHtml(text.slice(end))
}
