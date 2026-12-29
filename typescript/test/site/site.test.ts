import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import type { DocsManifest } from '../../src/site/agent-files.ts'
import type { SiteContent } from '../../src/site/content.ts'
import { prepareSite } from '../../src/site/prepare.ts'
import { createTempFolder } from '../temp-folder.ts'

async function prepare(files: Record<string, string>, { hasCustomTheme = false } = {}) {
  const source = await createTempFolder(files)
  const target = await createTempFolder()
  await prepareSite(source, target, { hasCustomTheme })

  const read = (path: string) => readFileSync(join(target, path), 'utf8')
  const content = JSON.parse(read('content.json')) as SiteContent
  return {
    read,
    has: (path: string) => existsSync(join(target, path)),
    content,
    getPage: (file: string) => content.pages.find((page) => page.file === file),
  }
}

test('links, files, includes and the menu', async () => {
  const site = await prepare(
    {
      'site.json': '{"title":"Docs","address":"/docs/","languages":{"":"English","hu":"Magyar"}}',
      'index.md': '# Home\n[g](guides/b.md#x) ![i](guides/_assets/i.png)',
      'guides/index.md': '---\norder: 1\nicon: 🎯\n---\n# Guides\nx',
      'guides/a.md': '# Zed\n<!--@include: ../shared/s.md-->',
      'guides/b.md': '---\norder: 1\n---\n# Last',
      'shared/s.md': '# S\nshared [home](../index.md)',
      'hu/index.md': '# Kezdőlap',
      'guides/_assets/i.png': 'png',
      '_site/custom.css': 'a{}',
    },
    { hasCustomTheme: true },
  )
  expect(site.read('pages/index.html')).toContain('href="/docs/guides/b#x"')
  expect(site.read('pages/index.html')).toContain('src="/docs/guides/_assets/i.png"')
  expect(site.read('pages/guides/a.html')).toContain('shared <a href="/docs/">home</a>')
  expect(site.has('public/guides/_assets/i.png')).toBe(true)
  expect(site.has('custom/custom.css')).toBe(true)

  const [english, hungarian] = site.content.languages
  expect(site.content.base).toBe('/docs/')
  expect(hungarian).toMatchObject({ folder: 'hu', name: 'Magyar', side: { '/': [{ link: '/hu/' }] } })
  expect(english!.side['/']).toEqual([
    { text: 'Home', link: '/' },
    {
      text: 'Guides',
      link: '/guides/',
      items: [
        { text: 'Last', link: '/guides/b' },
        { text: 'Zed', link: '/guides/a' },
      ],
    },
    { text: 'shared', items: [{ text: 'S', link: '/shared/s' }] },
  ])
})

test('README.md is the page of a folder without an index.md', async () => {
  const site = await prepare({
    'site.json': '{"title":"Docs","address":"/docs/"}',
    'README.md': '# Home\n[api](api/README.md) [web](web/README.md) [gone](old/index.md)',
    'api/README.md': '# The API\nx',
    'api/calls.md': '# Calls\n[up](README.md)',
    'web/index.md': '# The web app\nx',
    'web/README.md': '# About\nx',
  })
  expect(site.content.languages[0]!.side['/']).toEqual([
    { text: 'Home', link: '/' },
    { text: 'The API', link: '/api/', items: [{ text: 'Calls', link: '/api/calls' }] },
    { text: 'The web app', link: '/web/', items: [{ text: 'About', link: '/web/readme' }] },
  ])
  const home = site.read('pages/index.html')
  for (const address of ['/docs/api/', '/docs/web/readme', '/docs/old/']) expect(home).toContain(`href="${address}"`)
  expect(site.read('pages/api/calls.html')).toContain('href="/docs/api/"')
  expect(site.getPage('api/calls.html')!.trail).toEqual(['The API'])
})

test('a landing page takes the place of README.md', async () => {
  const site = await prepare({
    'site.json': '{"title":"Docs","address":"/docs/","landing":{"title":"Welcome"}}',
    'README.md': '# About this repository\nx',
    'a.md': '# A\n[home](README.md)',
  })
  expect(site.content.pages.map((page) => page.file)).toEqual(['index.html', 'a.html'])
  expect(site.read('pages/index.html')).toContain('Welcome')
  expect(site.read('pages/a.html')).toContain('href="/docs/"')
})

test('an include in code is an example of one', async () => {
  const site = await prepare({ 'a.md': '# A\n```\n<!--@include: b.md-->\n```\n[f](guides/)', 'b.md': 'secret', 'guides/x.md': '# X' })
  const html = await site.read('pages/a.html')
  expect(html).toContain('@include: b.md')
  expect(html).not.toContain('secret')
  expect(html).toContain('href="/guides/"')
})

test('includes that go round in a circle end', async () => {
  const site = await prepare({ 'a.md': '# A\n<!--@include: b.md-->', 'b.md': 'b\n<!-- @include: x -->\n<!--@include: a.md-->' })
  expect(site.read('pages/a.html')).toContain('b')
})

test('folders in the menu at the top have their own menus', async () => {
  const site = await prepare({
    'site.json': `{"title":"Docs","languages":{"":"English","hu":"Magyar"},"nav":[
      {"folder":"quests"},{"folder":"levels","text":"Player levels"},{"folder":"gone"},{"text":"Discord","link":"https://discord.gg/x"}]}`,
    'index.md': '# Home\nx',
    'quests/index.md': '# Side quests',
    'quests/about.md': '# About',
    'levels/setup/a.md': '# A',
    'hu/index.md': '# Kezdőlap\nx',
    'hu/other.md': '# Más',
    'hu/quests/index.md': '# Küldetések',
  })
  const discord = { text: 'Discord', link: 'https://discord.gg/x' }
  expect(site.content.languages).toEqual([
    {
      folder: '',
      name: 'English',
      top: [
        { text: 'Side quests', link: '/quests/about', section: '/quests/' },
        { text: 'Player levels', link: '/levels/setup/a', section: '/levels/' },
        discord,
      ],
      side: {
        '/levels/': [{ text: 'setup', items: [{ text: 'A', link: '/levels/setup/a' }] }],
        '/quests/': [{ text: 'About', link: '/quests/about' }],
      },
    },
    {
      folder: 'hu',
      name: 'Magyar',
      top: [{ text: 'Küldetések', link: '/hu/quests/', section: '/hu/quests/' }, discord],
      side: {
        '/': [
          { text: 'Kezdőlap', link: '/hu/' },
          { text: 'Más', link: '/hu/other' },
        ],
        '/hu/quests/': [{ text: 'Küldetések', link: '/hu/quests/' }],
      },
    },
  ])
})

test('a folder whose page has only a title opens its first page', async () => {
  const site = await prepare({
    'site.json': '{"title":"Docs","address":"/docs/","languages":{"":"English","de":"Deutsch"}}',
    'index.md': '# Home',
    'de/a.md': '# A\nx',
    'guides/index.md': '---\norder: 1\n---\n# Guides',
    'guides/second.md': '# Same title\nx',
    'guides/first.md': '# Same title\nx',
    'unwritten/index.md': '# Unwritten',
  })
  expect(site.getPage('index.html')!.redirectsTo).toBe('/guides/first')
  expect(site.getPage('guides/index.html')!.redirectsTo).toBe('/guides/first')
  expect(site.getPage('unwritten/index.html')!.redirectsTo).toBeUndefined()
  expect(site.content.languages[0]!.side['/']).toEqual([
    {
      text: 'Guides',
      items: [
        { text: 'Same title', link: '/guides/first' },
        { text: 'Same title', link: '/guides/second' },
      ],
    },
    { text: 'Unwritten', link: '/unwritten/' },
  ])
})

test("a section starts with the folder's own page, whatever its order", async () => {
  const site = await prepare({
    'site.json': '{"title":"Docs","nav":[{"folder":"levels"}]}',
    'index.md': '---\norder: 9\n---\n# Home\nx',
    'start.md': '---\norder: 1\n---\n# Start\nx',
    'levels/index.md': '---\norder: 3\n---\n# Levels\nx',
    'levels/config/index.md': '---\norder: 2\n---\n# Configuration',
    'levels/config/main.md': '# Main config\nx',
  })
  const { top, side } = site.content.languages[0]!
  expect(top).toEqual([{ text: 'Levels', link: '/levels/', section: '/levels/' }])
  expect(side['/']!.map((item) => item.text)).toEqual(['Home', 'Start'])
  expect(side['/levels/']!.map((item) => item.text)).toEqual(['Levels', 'Configuration'])
})

test('the theme of other people is left out', async () => {
  const site = await prepare({ 'a.md': 'x', '_site/theme.ts': 'evil()' })
  expect(site.has('custom')).toBe(false)
  expect(site.getPage('index.html')!.redirectsTo).toBe('/a')
})

test('addresses', async () => {
  const site = await prepare({
    'site.json': '{"title":"Docs","nav":[{"folder":"Side Quests"}]}',
    'index.md': '# Home\n[a](<Side Quests/First steps (1).md#x>) [gone](Not_there.md)',
    'Side Quests/index.md': '# Quests\nx',
    'Side Quests/First steps (1).md': '# First',
    'Side Quests/C.md': '# C',
    'Side Quests/C#.md': '# C sharp',
  })
  expect(site.read('pages/index.html')).toContain('href="/side-quests/first-steps-1#x"')
  expect(site.read('pages/index.html')).toContain('href="/not-there"')
  expect(site.has('pages/side-quests/index.html')).toBe(true)
  expect(site.has('pages/side-quests/first-steps-1.html')).toBe(true)
  // The order of the files decides which one gets the number.
  expect(site.read('pages/side-quests/c-2.html')).toContain('<h1>C <')
  expect(site.content.languages[0]!.side['/side-quests/']).not.toHaveLength(0)
})

test('the landing page', async () => {
  const site = await prepare({
    'site.json': `{"title":"Docs","address":"https://example.com/docs/","nav":[{"folder":"Quests"}],"landing":{
      "title":"Quests <b>","text":"Get it at [Modrinth](https://modrinth.com).","picture":"_assets/big one.png",
      "buttons":[{"folder":"Quests","text":"Start"},{"link":"javascript:evil()","text":"Evil"}],
      "cards":[{"folder":"Quests","picture":"_assets/q.png"},{"folder":"gone"},{"text":"Chat","link":"https://discord.gg/x","description":"Ask us"}]}}`,
    'index.md': '# The old start\nx',
    'Quests/index.md': '---\ndescription: All about quests\n---\n# Side quests',
    'Quests/Start.md': '# Start\n[home](../index.md)',
    '_assets/big one.png': 'png',
    '_assets/q.png': 'png',
  })
  const html = site.read('pages/index.html')
  expect(html).toContain('<h1>Quests &lt;b&gt;</h1>')
  expect(html).toContain('<a href="https://modrinth.com" target="_blank" rel="noopener noreferrer">Modrinth</a>')
  expect(html).toContain('src="/docs/_assets/big%20one.png"')
  expect(html).toContain('<a href="/docs/quests/start">Start</a>')
  expect(html).toContain(
    '<a class="card" href="/docs/quests/start"><img src="/docs/_assets/q.png" alt="" loading="lazy">' +
      '<strong>Side quests</strong><span>All about quests</span></a>',
  )
  expect(html).toContain('<a class="card" href="https://discord.gg/x"><strong>Chat</strong><span>Ask us</span></a></div>')
  expect(html).not.toMatch(/javascript:|old start|gone/)

  expect(site.getPage('index.html')).toMatchObject({ isLanding: true, title: 'Docs' })
  expect(site.getPage('index.html')!.redirectsTo).toBeUndefined()
  expect(site.read('public/quests/start.md')).toContain('[home](../index.html)')
  expect(site.content.languages[0]!.side).not.toHaveProperty('/')
  expect(site.read('public/sitemap.xml').split('<loc>https://example.com/docs/</loc>')).toHaveLength(2)
  expect(site.read('public/llms.txt')).not.toContain('index.html')
})

describe('files for search engines and agents', async () => {
  const files = {
    'site.json': `{"title":"Docs","description":"All of it","address":"https://example.com/docs/","languages":{"":"English","hu":"Magyar"},
      "dates":{"Guides/a.md":"2026-10-14"}}`,
    'index.md': '# Home\nWelcome',
    'Guides/index.md': '# All guides',
    'Guides/a.md': '---\ndescription: How it starts\n---\n# A\n[home](../index.md) ![p](_assets/P.png)',
    'hu/index.md': '# Kezdőlap\nSzia',
    'Guides/_assets/P.png': 'png',
  }

  test('sitemap.xml and robots.txt', async () => {
    const site = await prepare(files)
    const sitemap = site.read('public/sitemap.xml')
    expect(sitemap).toContain('<loc>https://example.com/docs/</loc>')
    expect(sitemap).toContain(
      '<loc>https://example.com/docs/guides/a</loc>\n    <lastmod>2026-10-14</lastmod>',
    )
    expect(sitemap).toContain('<loc>https://example.com/docs/hu/</loc>')
    expect(sitemap).not.toContain('docs/guides/</loc>') // a redirect
    expect(site.read('public/robots.txt')).toContain('Sitemap: https://example.com/docs/sitemap.xml')
  })

  test('the texts of the pages', async () => {
    const site = await prepare(files)
    expect(site.read('public/guides/a.md')).toBe('# A\n[home](../index.md) ![p](_assets/P.png)\n')
    expect(site.read('public/llms.txt')).toContain('- [A](guides/a.md): How it starts\n')
    expect(site.read('public/llms.txt')).toContain('## Magyar')
    expect(site.read('public/llms-full.txt')).toContain('\n<!-- kribble:page guides/a.md -->\n# A\n')
    expect(site.read('public/llms-full.txt')).toContain('[home](index.md)')
    expect(site.has('public/hu/llms-full.txt')).toBe(true)
    const manifest = JSON.parse(site.read('public/kribble-docs.json')) as DocsManifest
    expect(manifest.pages[1]).toEqual({
      title: 'A',
      description: 'How it starts',
      section: ['All guides'],
      md: 'guides/a.md',
      url: 'guides/a',
    })
  })

  test('the page in the content', async () => {
    const site = await prepare(files)
    expect(site.has('public/guides/_assets/P.png')).toBe(true)
    const html = site.read('pages/guides/a.html')
    expect(html).toContain('src="/docs/guides/_assets/P.png"')
    expect(html).toContain('<p class="lead"><a href="/docs/">home</a>')
    expect(site.getPage('guides/a.html')).toEqual({
      file: 'guides/a.html',
      title: 'A',
      description: 'How it starts',
      trail: ['All guides'],
      updated: '2026-10-14',
      markdown: '/guides/a.md',
      picture: '/_previews/guides/a.png',
    })
  })
})
