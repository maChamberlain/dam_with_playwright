import { arrowOf, expect, inTree, test } from './test.ts'
import { createFolder, listed, newFolder, uploaded, uploadImage } from './api/client.ts'

test('drag files and a folder to other folders with the mouse, and undo it', async ({ page, request }) => {
  const top = await newFolder(request, 'drag')
  for (const name of ['Inbox', 'Done']) await createFolder(request, top, name)
  await createFolder(request, `${top}/Done`, '2026')
  await uploadImage(request, `${top}/Inbox`, 'photo.png')
  await uploaded(request, `${top}/Inbox`, 'one.txt')
  await uploaded(request, `${top}/Inbox`, 'two.txt')
  const names = async (folder: string) => (await listed(request, `${top}${folder}`)).items.map(({ name }) => name)
  await page.goto('/')
  await inTree(page, top.slice(1)).click()
  await inTree(page, 'Inbox').click()
  const message = page.getByRole('group', { name: 'Message' })

  // By its picture, which a browser would otherwise drag by itself.
  await page.getByRole('img', { name: 'Thumbnail of photo.png' }).dragTo(inTree(page, 'Done'))
  await expect(message).toContainText(`Moved "photo.png" to ${top}/Done`)
  await expect(page.getByRole('row', { name: 'photo.png' })).toBeHidden()
  expect(await names('/Done')).toEqual(['photo.png'])
  await expect(page.getByText(/^Uploaded/)).toBeHidden()

  // Several at once, into a folder that opens while they are held over the one it is in.
  await arrowOf(page, 'Done').click()
  await expect(inTree(page, '2026')).toBeVisible()
  await arrowOf(page, 'Done').click()
  await expect(inTree(page, '2026')).toBeHidden()
  await page.getByRole('checkbox', { name: 'Select one.txt' }).check()
  await page.getByRole('checkbox', { name: 'Select two.txt' }).check()
  await page.getByRole('button', { name: 'one.txt' }).hover()
  await page.mouse.down()
  await inTree(page, 'Done').hover()
  await inTree(page, 'Done').hover({ position: { x: 40, y: 10 } })
  await expect(inTree(page, '2026')).toBeVisible()
  await page.screenshot({ path: '../_temporary/playwright/drag-over-light.png' })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({ path: '../_temporary/playwright/drag-over-dark.png' })
  await inTree(page, '2026').hover()
  await inTree(page, '2026').hover({ position: { x: 40, y: 10 } })
  await page.mouse.up()
  await expect(message).toContainText(`Moved 2 items to ${top}/Done/2026`)
  expect(await names('/Done/2026')).toEqual(['one.txt', 'two.txt'])

  await message.getByRole('button', { name: 'Undo' }).click()
  await expect(message).toContainText('Moved back 2 items')
  await expect(page.getByRole('row', { name: 'two.txt' })).toBeVisible()
  expect(await names('/Inbox')).toEqual(['one.txt', 'two.txt'])

  // The open folder, onto a step in the path and into another folder.
  await inTree(page, 'Inbox').dragTo(inTree(page, 'Done'))
  await expect(message).toContainText(`Moved "Inbox" to ${top}/Done`)
  const path = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(path.getByRole('button', { name: 'Done' })).toBeVisible()
  await inTree(page, 'Inbox').dragTo(path.getByRole('button', { name: top.slice(1) }))
  await expect(message).toContainText(`Moved "Inbox" to ${top}`)
  await expect(path.getByRole('button', { name: 'Done' })).toBeHidden()
  await expect(page.getByRole('row', { name: 'two.txt' })).toBeVisible()

  // From the grid too.
  await page.getByRole('button', { name: 'Grid', exact: true }).click()
  await page.getByRole('listitem').filter({ hasText: 'two.txt' }).dragTo(inTree(page, 'Done'))
  await expect(message).toContainText(`Moved "two.txt" to ${top}/Done`)
  expect(await names('/Inbox')).toEqual(['one.txt'])
})
