import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { listed, newFolder } from './api/client.ts'

test('drop a folder from the computer and find everything in it uploaded', async ({ page, request }, testInfo) => {
  const folder = await newFolder(request, 'drop')
  const photos = testInfo.outputPath('Photos')
  await mkdir(join(photos, 'Team', 'Empty'), { recursive: true })
  await writeFile(join(photos, 'Team', 'inner.txt'), 'inner')
  // Left by the system, so not uploaded.
  await writeFile(join(photos, 'Team', 'Thumbs.db'), 'hidden')
  // A browser reads a folder 100 files at a time, so this takes more than one read.
  const names = Array.from({ length: 105 }, (_, number) => `file-${String(number).padStart(3, '0')}.txt`)
  await Promise.all(names.map((name) => writeFile(join(photos, name), name)))
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await expect(page.getByText('No folders yet')).toBeVisible()

  // Playwright's own drop takes files only. This is how the browser itself is told of a drag.
  const browser = await page.context().newCDPSession(page)
  const data = { items: [], files: [photos], dragOperationsMask: 1 }
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
    await browser.send('Input.dispatchDragEvent', { type, x: 300, y: 300, data })
  }

  await expect(page.getByRole('progressbar', { name: 'Upload progress' })).toBeVisible()
  await expect(page.getByText('Uploaded folder Photos with 106 files')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('progressbar', { name: 'Upload progress' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Photos' })).toBeVisible()
  await page.screenshot({ path: '../_temporary/playwright/drop-folder.png' })
  const all = await listed(request, folder, { recursive: true, limit: 100 })
  expect(all.total).toBe(106)
  expect((await listed(request, `${folder}/Photos/Team`)).items.map((item) => item.name)).toEqual(['inner.txt'])
  const inside = await request.get('/api/folders', { params: { parent: `${folder}/Photos/Team` } })
  expect((await inside.json()).map((item: { name: string }) => item.name)).toEqual(['Empty'])
})

test('ask before leaving the page while a file is being uploaded', async ({ page, request }) => {
  const folder = await newFolder(request, 'leave')
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  let release = () => {}
  const held = new Promise<void>((go) => (release = go))
  await page.route('**/api/assets', async (route) => {
    if (route.request().method() === 'POST') await held
    await route.continue()
  })
  await page
    .getByLabel('File', { exact: true })
    .setInputFiles({ name: 'slow.txt', mimeType: 'text/plain', buffer: Buffer.from('slow') })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByRole('progressbar', { name: 'Upload progress' })).toBeVisible()

  const asked = page.waitForEvent('dialog')
  await page.close({ runBeforeUnload: true })
  const dialog = await asked
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss()

  // Staying lets the upload finish.
  release()
  await expect(page.getByText('Uploaded slow.txt')).toBeVisible()
})
