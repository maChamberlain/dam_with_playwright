import { answer, expect, openFolderSettings, test, type Page } from './test.ts'
import { newFolder, uploaded } from './api/client.ts'

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('delete a file, then the folder it was in', async ({ page, request }) => {
  const folder = `delete-${Date.now()}`
  // Each run starts with an empty store, so there is nothing to clean up.
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  for (const name of ['old.txt', 'other.txt']) {
    const upload = await request.post('/api/assets', {
      multipart: { folder: `/${folder}`, file: { name, mimeType: 'text/plain', buffer: Buffer.from('hello') } },
    })
    expect(upload.status()).toBe(201)
  }
  await page.goto('/')
  await page.getByRole('button', { name: folder }).click()

  await page.getByRole('button', { name: 'old.txt' }).click()
  await page.getByRole('button', { name: 'Delete file' }).click()
  await answer(page, 'Move to trash')
  await expect(page.getByRole('cell', { name: 'old.txt' })).toBeHidden()
  await expect(page.getByRole('cell', { name: 'other.txt' })).toBeVisible()

  await openFolderSettings(page)
  await page.getByRole('button', { name: 'Delete folder' }).click()
  await answer(page, 'Move to trash')
  await expect(page.getByRole('button', { name: folder })).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('All assets')
  await expect(page.getByRole('button', { name: folder })).toHaveCount(0)
})

test('delete a file and undo it with the keyboard alone', async ({ page, request }) => {
  const folder = await newFolder(request, 'undo')
  const name = `a_file_with_a_very_long_name_and_no_spaces_at_all.txt`
  await uploaded(request, folder, name)
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await page.getByRole('button', { name }).click()
  const remove = page.getByRole('button', { name: 'Delete file' })
  const question = page.getByRole('alertdialog')
  await remove.focus()
  await page.keyboard.press('Enter')

  // It starts on Cancel, so pressing Enter again deletes nothing.
  await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(question).toBeHidden()
  await expect(remove).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(question).toBeHidden()
  await expect(remove).toBeFocused()

  await page.keyboard.press('Enter')
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 800 })
      await expect(question).toBeInViewport({ ratio: 1 })
      await page.screenshot({ path: `../_temporary/playwright/question-${width}-${scheme}.png` })
    }
  }
  await page.keyboard.press('Tab')
  await expect(question.getByRole('button', { name: 'Move to trash' })).toBeFocused()
  await page.keyboard.press('Enter')

  const message = page.getByRole('group', { name: 'Message' })
  await expect(message).toContainText(`Moved "${name}" to the trash`)
  // The keyboard goes on at the message, which waits for as long as it is there.
  await page.keyboard.press('Tab')
  await expect(message.getByRole('button', { name: 'Undo' })).toBeFocused()
  for (const scheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      expect(await overflow(page), `at ${width}`).toBe(0)
      await expect(message).toBeInViewport({ ratio: 1 })
      await page.screenshot({ path: `../_temporary/playwright/message-${width}-${scheme}.png` })
    }
  }
  await page.keyboard.press('Enter')
  await expect(page.getByRole('cell', { name })).toBeVisible()
  // Nothing went wrong, so it goes by itself.
  await expect(message).toContainText('Restored')
  await expect(message).toBeHidden({ timeout: 8000 })
})
