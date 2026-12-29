import { expect, test, type Page } from './test.ts'
import { attach, expectThumbnailStatus, newFolder, png, protect, uploadImage, uploaded, word } from './api/client.ts'

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('show files in a grid, open one with the keyboard, and find the grid again later', async ({ page, request }) => {
  const folder = await newFolder(request, 'grid')
  const long = `a_file_with_a_very_long_name_and_no_spaces_${word()}.docx`
  const found = word()
  for (const [name, width, height] of [['tall.png', 300, 900], ['wide.png', 900, 300]] as const) {
    await uploaded(request, folder, name, png(width, height), 'image/png')
    await expectThumbnailStatus(request, `${folder}/${name}`, 'ready')
  }
  await uploadImage(request, folder, 'small.png')
  await uploaded(request, folder, long, Buffer.from('hello'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  await protect(request, 'file', `${folder}/small.png`)
  await attach(request, `${folder}/wide.png`, 'rules.md', found)
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await expect(page.getByRole('table', { name: 'Files' })).toBeVisible()

  // Previews in the list are small, whatever their shape.
  for (const name of ['tall.png', 'wide.png']) {
    const picture = page.getByRole('img', { name: `Thumbnail of ${name}` })
    await expect(picture).toHaveJSProperty('complete', true)
    await expect(picture).not.toHaveJSProperty('naturalWidth', 0)
    // All of it, as a cropped logo is hard to recognise.
    await expect(picture).toHaveCSS('object-fit', 'scale-down')
    const preview = (await picture.boundingBox())!
    expect(Math.max(preview.width, preview.height), name).toBeLessThanOrEqual(64)
  }
  await page.screenshot({ path: '../_temporary/playwright/list-light.png' })

  const button = page.getByRole('button', { name: 'Grid', exact: true })
  await button.focus()
  await page.keyboard.press('Enter')
  const grid = page.getByRole('list', { name: 'Files' })
  await expect(grid.getByRole('listitem')).toHaveCount(4)
  await expect(button).toBeFocused()
  const [tall, wide] = await Promise.all(
    ['tall.png', 'wide.png'].map((name) => grid.getByRole('listitem').filter({ hasText: name }).boundingBox()),
  )
  // Beside each other, and equally large.
  expect(tall!.y).toBe(wide!.y)
  expect(tall!.width).toBeCloseTo(wide!.width, 0)
  expect((await page.getByRole('img', { name: 'Thumbnail of wide.png' }).boundingBox())!.width).toBeGreaterThan(120)

  await grid.getByRole('button', { name: 'wide.png' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('complementary', { name: 'File details' })).toBeVisible()
  const tick = grid.getByRole('checkbox', { name: 'Select tall.png' })
  await tick.check()
  const square = (await tick.boundingBox())!
  expect(square.height).toBeCloseTo(square.width, 0)
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const [width, height] of [[320, 800], [1280, 800], [2560, 1440]]) {
      await page.setViewportSize({ width, height })
      expect(await overflow(page), `sideways at ${width}`).toBe(0)
      await page.screenshot({ path: `../_temporary/playwright/grid-${width}-${scheme}.png`, fullPage: true })
    }
  }

  await page.reload()
  await page.getByLabel('Search all files').fill(found)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  const result = page.getByRole('list', { name: 'Search results' }).getByRole('listitem')
  await expect(result).toHaveCount(1)
  await expect(result).toContainText('Found in rules.md')
})
