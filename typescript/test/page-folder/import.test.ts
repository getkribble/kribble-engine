import { expect, test } from 'vitest'
import { prepareImport } from '../../src/page-folder/import.ts'

function createFolder(pages: Record<string, string>, files: string[] = []) {
  return { root: '', pages: new Map(Object.entries(pages)), files: new Set(files) }
}

test('fits pages from elsewhere to a space', () => {
  const folder = createFolder(
    {
      'docs/README.md': 'See [how](What%3F.md#why) and ![a](images/a%20b.png).',
      'docs/What?.md': "---\ntitle: 'What: this'\norder: 2\n---\n\nBack [home](README.md).",
      'docs/old/_folder.md': '---\nname: Old\n---\n',
      'docs/A.md': '# Own\n',
      'docs/node_modules/x/r.md': 'no',
      '.github/pull.md': 'no',
      '../out.md': 'no',
      'docs/images/_assets/no.md': 'no',
    },
    ['docs/images/a b.png', 'docs/_assets/b.png', 'docs/package.json', 'a#1.png'],
  )
  expect(prepareImport(folder)).toEqual({
    pages: [
      { path: 'docs/A.md', text: '# Own\n' },
      { path: 'docs/index.md', text: '# docs\n\nSee [how](What.md#why) and ![a](<images/_assets/a b.png>).\n' },
      { path: 'docs/What.md', text: '---\norder: 2\n---\n\n# What: this\n\nBack [home](index.md).\n' },
      { path: 'docs/old/index.md', text: '# Old\n' },
    ],
    files: { 'docs/images/a b.png': 'docs/images/_assets/a b.png', 'docs/_assets/b.png': 'docs/_assets/b.png' },
  })
})

test('gives every page a different name', () => {
  const { pages } = prepareImport(createFolder({ 'a?.md': '# 1', 'a*.md': '# 2', '???.md': '# 3' }))
  expect(pages.map((page) => page.path).sort()).toEqual(['Untitled.md', 'a 2.md', 'a.md'])
})
