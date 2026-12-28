import { symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { getSortedPagePaths, readPageFolder } from '../../src/page-folder/page-folder.ts'
import { createTempFolder } from '../temp-folder.ts'

// Windows only lets administrators create symbolic links.
test.skipIf(process.platform === 'win32')('symbolic links are left out', async () => {
  const root = await createTempFolder({ 'pages/a.md': '', 'secret.md': '' })
  await symlink(join(root, 'secret.md'), join(root, 'pages/b.md'))
  await symlink(root, join(root, 'pages/c'))
  expect(getSortedPagePaths(await readPageFolder(join(root, 'pages')))).toEqual(['a.md'])
})
