import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { addBlocksFromFolder } from '../../src/blocks/added-blocks.ts'
import { renderHtml } from '../../src/page/html.ts'
import { parsePage } from '../../src/page/page.ts'
import type { SiteContent } from '../../src/site/content.ts'
import { prepareSite } from '../../src/site/prepare.ts'
import { createTempFolder } from '../temp-folder.ts'

const PRICE = `
import { currency } from './currency.js'
export default { kind: 'text', name: 'price', toHtml: ({ text }, html) => '<b>' + html.escape(text.trim()) + currency + '</b>' }
`

test('blocks can come from a folder, and one with a mistake is left out', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const folder = await createTempFolder({
    'price/block.js': PRICE,
    'price/currency.js': "export const currency = ' Ft'",
    'broken/block.js': 'export default {',
    'odd/block.js': "export default { kind: 'magic', name: 'odd' }",
    'README.md': 'Not a block.',
  })
  await addBlocksFromFolder(folder)
  expect(renderHtml(parsePage('```price\n5 < 6\n```'))).toBe('<b>5 &lt; 6 Ft</b>')
  expect(log.mock.calls.flat()).toEqual([
    expect.stringMatching(/broken.*can't be used/),
    expect.stringContaining(`"magic" isn't a kind of block`),
  ])
  log.mockRestore()
})

test('a site has what its blocks need in a browser', async () => {
  const source = await createTempFolder({ 'index.md': '# Home' })
  const target = await createTempFolder()
  const addedBlocksFolder = await createTempFolder({ 'a/block.js': '', 'a/styles.css': 'a {}', 'b/block.js': '', 'b/behaviour.js': '' })
  await prepareSite(source, target, { hasCustomTheme: false, addedBlocksFolder })
  const { addedBlocks } = JSON.parse(readFileSync(join(target, 'content.json'), 'utf8')) as SiteContent
  expect(addedBlocks).toEqual([{ styles: '/_blocks/a/styles.css' }, { behaviour: '/_blocks/b/behaviour.js' }])
  expect(existsSync(join(target, 'public/_blocks/a/styles.css'))).toBe(true)
})
