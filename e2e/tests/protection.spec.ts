import { answer, expect, openFolderSettings, openTab, test } from './test.ts'
import { attached, newFolder, uploaded, uploadImage } from './api/client.ts'

const sideways = () => document.documentElement.scrollWidth - document.documentElement.clientWidth

test('protect a file, then its folder, and free them again', async ({ page, request }) => {
  const folder = await newFolder(request, 'brand')
  await uploadImage(request, folder, 'logo.png')
  await uploaded(request, folder, 'notes.txt')
  await attached(request, `${folder}/logo.png`, 'agent-rules.md', 'Do not stretch it')
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await page.getByRole('button', { name: 'logo.png' }).click()
  const details = page.getByRole('complementary', { name: 'File details' })
  const files = page.getByRole('region', { name: 'File list' })

  await openTab(page, 'Access')
  await details.getByRole('checkbox', { name: 'Protect file' }).check()

  await expect(files.getByRole('row', { name: 'logo.png' })).toContainText('Protected')
  await expect(files.getByRole('row', { name: 'notes.txt' })).not.toContainText('Protected')
  await expect(details.getByRole('button', { name: 'Delete file' })).toBeHidden()
  await openTab(page, 'Attachments')
  await details.getByRole('button', { name: 'agent-rules.md' }).click()
  await expect(details.getByRole('textbox', { name: 'Text', exact: true })).toHaveValue('Do not stretch it')
  await page.screenshot({ path: '../_temporary/playwright/protection-file.png' })

  // Its folder is refused, with the reason. So is deleting it by selecting it.
  const settings = await openFolderSettings(page)
  await page.getByRole('button', { name: 'Delete folder' }).click()
  await answer(page, 'Move to trash')
  const reason = `"${folder}/logo.png" is protected`
  await expect(settings.getByRole('alert')).toContainText(reason)
  await page.getByRole('checkbox', { name: 'Select logo.png' }).check()
  await page.getByRole('button', { name: 'Delete selected' }).click()
  await answer(page, 'Move to trash')
  await expect(page.getByRole('region', { name: 'Selection' }).getByRole('alert')).toContainText(reason)
  await page.getByRole('button', { name: 'Clear selection' }).click()

  await openTab(page, 'Access')
  await page.getByRole('checkbox', { name: 'Protect folder and everything in it' }).check()

  await expect(files.getByRole('row', { name: 'notes.txt' })).toContainText('Protected')
  await expect(details.getByText(`Protected by the folder ${folder}.`)).toBeVisible()
  await expect(page.getByRole('button', { name: 'New folder' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Upload', exact: true })).toBeHidden()
  await page.screenshot({ path: '../_temporary/playwright/protection-folder.png' })
  await page.setViewportSize({ width: 360, height: 800 })
  expect(await page.evaluate(sideways)).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/protection-narrow.png', fullPage: true })

  await page.getByRole('checkbox', { name: 'Protect folder and everything in it' }).uncheck()
  await details.getByRole('checkbox', { name: 'Protect file' }).uncheck()
  await details.getByRole('button', { name: 'Delete file' }).click()
  await answer(page, 'Move to trash')
  await expect(files.getByRole('row', { name: 'logo.png' })).toBeHidden()
})
