// The cases that every implementation has to pass (cases/README.md). `pnpm vitest run -u` rewrites them.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import {
  getCodeColours,
  getPageInfo,
  getProblems,
  getSyntaxRanges,
  loadCodeLanguages,
  parsePage,
  renderHtml,
} from '../src/index.ts'

const CASES = join(import.meta.dirname, '../../cases/pages')
const names = readdirSync(CASES).filter((file) => file.endsWith('.md')).map((file) => file.slice(0, -'.md'.length))

test.each(names)('%s', async (name) => {
  const file = join(CASES, name)
  const page = parsePage(readFileSync(`${file}.md`, 'utf8'))
  await loadCodeLanguages(page)
  const said = {
    info: getPageInfo(page, `${name}.md`),
    problems: getProblems(page),
    syntaxRanges: getSyntaxRanges(page),
    codeColours: getCodeColours(page, { from: 0, to: page.source.length }),
  }
  await expect(`${renderHtml(page)}\n`).toMatchFileSnapshot(`${file}.html`)
  await expect(`${JSON.stringify(said, null, 2)}\n`).toMatchFileSnapshot(`${file}.json`)
})
