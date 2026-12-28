import { expect, test } from 'vitest'
import { getEmbedAddress } from '../../src/page/addresses.ts'
import { renderHtml } from '../../src/page/html.ts'
import { parsePage } from '../../src/page/page.ts'

test.each([
  ['https://www.youtube.com/watch?v=abc', 'https://www.youtube-nocookie.com/embed/abc'],
  ['https://youtu.be/abc?t=3', 'https://www.youtube-nocookie.com/embed/abc'],
  ['https://youtu.be/', undefined],
  ['https://vimeo.com/123', 'https://player.vimeo.com/video/123'],
  ['https://vimeo.com/channels/staff/123', 'https://player.vimeo.com/video/123'],
  ['https://vimeo.com/pricing', undefined],
  ['https://www.loom.com/share/abc', 'https://www.loom.com/embed/abc'],
  ['https://www.loom.com/pricing', undefined],
  ['https://codesandbox.io/s/abc', 'https://codesandbox.io/embed/abc'],
  ['https://example.com/a', undefined],
])('the player of %s', (address, player) => {
  expect(getEmbedAddress(address)).toBe(player)
})

test('only websites open in a new tab', () => {
  const html = renderHtml(parsePage('[a](http-basics.md) [b](https://b.hu)'))
  expect(html).toBe('<p><a href="http-basics.md">a</a> <a href="https://b.hu" target="_blank" rel="noopener noreferrer">b</a></p>')
})

test('links to folders lead to them, and keep what follows', () => {
  const html = renderHtml(parsePage('[a](guides/) [b](../) [c](x.pdf?a=1#p)'), {
    path: 'docs/a.md',
    getPageAddress: (path) => '/s/' + path,
    getFileAddress: (path) => '/f/' + path,
  })
  expect(html).toBe('<p><a href="/s/docs/guides/">a</a> <a href="/s/">b</a> <a href="/f/docs/x.pdf?a=1#p">c</a></p>')
})
