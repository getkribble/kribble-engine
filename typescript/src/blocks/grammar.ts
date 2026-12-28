// Syntax highlighting of blocks, in the format of TextMate grammars, as in VS Code.

export interface Grammar {
  patterns: GrammarRule[]
  /** Named rules, for `include: '#name'`. */
  repository?: Record<string, GrammarRule>
}

/** Matches text with `match`, or from `begin` to `end`. These are regular expressions. */
export interface GrammarRule {
  /** The scope, such as "keyword", "string", "comment" or "constant.numeric". It sets the colour. */
  name?: string
  match?: string
  /** Rules for the groups of `match`, by number. */
  captures?: Record<string, GrammarRule>

  begin?: string
  end?: string
  beginCaptures?: Record<string, GrammarRule>
  endCaptures?: Record<string, GrammarRule>
  /** The scope of what is in between. */
  contentName?: string

  patterns?: GrammarRule[]
  /** A rule of the repository, "#name", or the whole grammar, "$self". */
  include?: string
}
