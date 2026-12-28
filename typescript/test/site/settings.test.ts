import { expect, test } from 'vitest'
import { readSiteSettings } from '../../src/site/settings.ts'
import { createTempFolder } from '../temp-folder.ts'

test('a setting that is null is as if it were missing', async () => {
  // The server writes null for missing values.
  const root = await createTempFolder({
    'site.json': '{"title": "T", "description": null, "languages": null, "nav": [{"folder": "a", "text": null}]}',
  })
  expect(await readSiteSettings(root)).toEqual({ title: 'T', description: '', address: '', nav: [{ folder: 'a' }] })
})

test('says what is wrong in the file', async () => {
  const root = await createTempFolder({ 'site.json': '{' })
  await expect(readSiteSettings(root)).rejects.toThrow(/^site\.json: /)
})
