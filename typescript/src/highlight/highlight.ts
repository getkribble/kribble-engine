// A language is loaded when a page first needs it.

import { codeToTokensBase, createShikiPrimitive } from '@shikijs/primitive'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import { type BundledLanguage, bundledLanguages } from 'shiki/langs'
import { findFencedBlock, getColouredLanguages } from '../blocks/known-blocks.ts'
import { CLASS_THEME, getColourClass } from './class-theme.ts'

/** A part of the code on one line. */
export interface ColouredCode {
  from: number
  to: number
  /** page-ui/page.css has its colour. */
  class: string
}

const MARKDOWN_SCOPE = 'text.html.markdown'

const shiki = createShikiPrimitive({
  themes: [CLASS_THEME],
  langs: [],
  // Skips grammar rules that JavaScript can't express, instead of failing.
  engine: createJavaScriptRegexEngine({ forgiving: true }),
})

/** Also true for an unknown language, which has no colours. */
export function isLanguageLoaded(language: string) {
  const lang = normalize(language)
  return !isKnownLanguage(lang) || shiki.getLoadedLanguages().includes(lang)
}

export async function loadLanguages(languages: Iterable<string>) {
  const missing = [...languages]
    .map(normalize)
    .filter(isKnownLanguage)
    .filter((language) => !isLanguageLoaded(language))
  if (missing.some(isMarkdown)) await loadBlocksInMarkdown()
  await shiki.loadLanguage(...missing.map(getGrammar))
}

/** Colours diagrams and the like in a page that is shown as code. */
async function loadBlocksInMarkdown() {
  const languages = getColouredLanguages()
  await loadLanguages(languages)
  await shiki.loadLanguage(...languages.map(getGrammarInMarkdown))
}

/** The grammars that colour diagrams and the like in an editor with TextMate grammars, such as VS Code. */
export function getEditorGrammars() {
  return getColouredLanguages().flatMap((language) => [getBlockGrammar(language)!, getGrammarInMarkdown(language)])
}

function getGrammarInMarkdown(language: string) {
  return {
    name: `${language}-in-markdown`,
    scopeName: `markdown.${language}`,
    injectTo: [MARKDOWN_SCOPE],
    injectionSelector: `L:${MARKDOWN_SCOPE}`,
    repository: {},
    patterns: [{
      begin: `^\\s*(\`{3,}|~{3,})${language}\\b.*$`,
      end: '^\\s*\\1\\s*$',
      patterns: [{ include: `source.${language}` }],
    }],
  }
}

function isMarkdown(language: string) {
  return language === 'markdown' || language === 'md'
}

function getGrammar(language: string) {
  return getBlockGrammar(language) ?? bundledLanguages[language as BundledLanguage]
}

function getBlockGrammar(language: string) {
  const grammar = findFencedBlock(language)?.grammar
  return grammar && { scopeName: `source.${language}`, repository: {}, ...grammar, name: language }
}

/** Returns the pieces in order. Empty for a language that is unknown or not loaded. */
export function findColouredCode(language: string, text: string) {
  const lang = normalize(language)
  if (!isKnownLanguage(lang) || !isLanguageLoaded(lang)) return []

  const pieces: ColouredCode[] = []
  for (const line of codeToTokensBase(shiki, text, { lang, theme: CLASS_THEME.name })) {
    for (const { content, offset, color } of line) {
      const colourClass = getColourClass(color)
      const isBlank = content.trim() === ''
      if (!colourClass || isBlank) continue
      const last = pieces.at(-1)
      // Shiki splits at every quote and backslash.
      if (last?.class === colourClass && last.to === offset) last.to += content.length
      else pieces.push({ from: offset, to: offset + content.length, class: colourClass })
    }
  }
  return pieces
}

function isKnownLanguage(language: string) {
  return findFencedBlock(language)?.grammar !== undefined || Object.hasOwn(bundledLanguages, language)
}

function normalize(language: string) {
  return language.toLowerCase()
}
