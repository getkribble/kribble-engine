// The settings of a page: the lines between two --- at its top.

export interface Settings {
  /** Replaces the page's first text in lists. */
  description: string
  order: number | null
  /** Unknown settings, by name. Word templates can use them, such as a document number. */
  other: Record<string, string>
}

const DELIMITER = '---'

/** `bodyStart` is where the text after the settings starts, or 0 without settings. */
export function parseSettings(source: string): { settings: Settings; bodyStart: number } {
  const { lines, bodyStart } = findSettingLines(source)
  const settings: Settings = { description: '', order: null, other: {} }
  for (const line of lines) {
    const { name, value } = parseSetting(line)
    if (name === 'description') settings.description = value
    else if (name === 'order') settings.order = /^[+-]?\d+$/.test(value) ? Number(value) : settings.order
    else if (name && value) settings.other[name] = value
  }
  return { settings, bodyStart }
}

function findSettingLines(source: string) {
  const lines: string[] = []
  let lineStart = 0
  while (lineStart < source.length) {
    const lineBreak = source.indexOf('\n', lineStart)
    const lineEnd = lineBreak < 0 ? source.length : lineBreak
    const line = source.slice(lineStart, lineEnd)
    const isFirstLine = lineStart === 0
    lineStart = lineEnd + 1

    const isDelimiter = /^---[ \r]*$/.test(line)
    if (isFirstLine && (!isDelimiter || lineBreak < 0)) break
    if (!isFirstLine && isDelimiter) return { lines, bodyStart: Math.min(lineStart, source.length) }
    if (!isFirstLine) lines.push(line.replace(/\r+$/, ''))
  }
  // Without a second delimiter, the first one is a divider.
  return { lines: [], bodyStart: 0 }
}

export function parseSetting(line: string) {
  const colon = line.indexOf(':')
  if (colon < 0) return { name: line.trim(), value: '' }
  return { name: line.slice(0, colon).trim(), value: unquote(line.slice(colon + 1).trim()) }
}

function unquote(value: string) {
  if (/^'.*'$/s.test(value)) return value.slice(1, -1).replaceAll("''", "'")
  if (/^".*"$/s.test(value)) {
    try {
      return JSON.parse(value) as string
    } catch {
      return value
    }
  }
  return value
}

export function getBody(source: string) {
  return source.slice(parseSettings(source).bodyStart)
}

/** Adds a setting, or replaces its value. */
export function withSetting(source: string, name: string, value: string) {
  const { lines, body } = splitSettings(source)
  const newLine = `${name}: ${value}`
  const index = lines.findIndex((line) => parseSetting(line).name === name)
  if (index >= 0) return joinSettings(lines.with(index, newLine), body)
  return joinSettings([...lines, newLine], lines.length === 0 ? '\n' + body : body)
}

/** The lines between the two delimiters, and what follows. */
export function splitSettings(source: string) {
  const { lines, bodyStart } = findSettingLines(source)
  return { lines, body: source.slice(bodyStart) }
}

export function joinSettings(lines: string[], body: string) {
  return [DELIMITER, ...lines, DELIMITER, body].join('\n')
}
