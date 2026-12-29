import { expect, test, type Page } from '@playwright/test'
import { createFolder, newFolder, uploadImage } from './api/client.ts'

/** How far the page scrolls sideways. */
function overflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
}

/** 0 is black and 255 is white. */
function brightness(page: Page) {
  return page.evaluate(() => {
    const [red, green, blue] = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number)
    return (red + green + blue) / 3
  })
}

test('the page has clear areas, fits a narrow window and follows light or dark', async ({ page, request }) => {
  const unique = `${Date.now()}`
  const folder = `layout-${unique}`
  // Long names with nowhere to break are what push a page sideways.
  const inner = `a_folder_with_a_very_long_name_and_no_spaces_${unique}`
  const file = `a_file_with_a_very_long_name_and_no_spaces_${unique}.docx`
  await request.post('/api/folders', { data: { parent: '/', name: folder } })
  await request.post('/api/folders', { data: { parent: `/${folder}`, name: inner } })
  const response = await request.post('/api/assets', {
    multipart: {
      folder: `/${folder}`,
      file: {
        name: file,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: Buffer.from('hello'),
      },
    },
  })
  expect(response.status()).toBe(201)

  await page.setViewportSize({ width: 360, height: 800 })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await page.getByRole('button', { name: folder }).click()
  await page.getByRole('button', { name: file }).click()
  await expect(page.getByRole('heading', { name: file })).toBeVisible()

  await expect(page.getByRole('banner').getByRole('heading', { name: 'Digital Assets' })).toBeVisible()
  const folders = page.getByRole('region', { name: 'Folder list' })
  await expect(folders.getByRole('button', { name: inner })).toBeVisible()
  const files = page.getByRole('region', { name: 'File list' })
  await expect(files.getByRole('table', { name: 'Files' })).toBeVisible()

  expect(await overflow(page)).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/layout-narrow-light.png', fullPage: true })
  expect(await brightness(page)).toBeGreaterThan(200)

  await page.emulateMedia({ colorScheme: 'dark' })
  expect(await brightness(page)).toBeLessThan(60)
  await page.screenshot({ path: '../_temporary/playwright/layout-narrow-dark.png', fullPage: true })

  await page.setViewportSize({ width: 1280, height: 800 })
  expect(await overflow(page)).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/layout-wide-dark.png', fullPage: true })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.screenshot({ path: '../_temporary/playwright/layout-wide-light.png', fullPage: true })

  // Search results have one more column.
  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByLabel('Search all files').fill(file)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(files.getByRole('table', { name: 'Search results' })).toBeVisible()
  expect(await overflow(page)).toBe(0)
  await page.screenshot({ path: '../_temporary/playwright/layout-narrow-search.png', fullPage: true })
})

test('the page rescales with the window', async ({ page, request }) => {
  const folder = await newFolder(request, 'rescale')
  await createFolder(request, folder, 'inner')
  await uploadImage(request, folder, 'photo.png')
  await page.goto('/')
  await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
  await page.getByRole('button', { name: 'photo.png' }).click()
  const panels = {
    folders: page.getByRole('region', { name: 'Folder list' }),
    files: page.getByRole('region', { name: 'File list' }),
    details: page.getByRole('complementary', { name: 'File details' }),
  }
  await expect(panels.details).toBeVisible()

  /** The size of text, and the panels, at a window size. The page is not loaded again. */
  async function at(width: number, height: number) {
    await page.setViewportSize({ width, height })
    expect(await overflow(page), `sideways at ${width}`).toBe(0)
    const boxes = await Promise.all(Object.values(panels).map((panel) => panel.boundingBox()))
    const text = await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize))
    await page.screenshot({ path: `../_temporary/playwright/rescale-${width}.png` })
    const [folders, files, details] = boxes.map((box) => box!)
    // The title lines up with the page below it.
    if (width > 480) {
      const title = await page.getByRole('heading', { name: 'Digital Assets' }).boundingBox()
      expect(title!.x, `title at ${width}`).toBeCloseTo(boxes[0]!.x, 0)
    }
    // From the left of the first panel to the right of the last, whichever way they are arranged.
    const used = Math.max(...boxes.map((box) => box!.x + box!.width)) - Math.min(...boxes.map((box) => box!.x))
    return { text, folders, files, details, used: used / width }
  }

  const sizes = new Map<number, Awaited<ReturnType<typeof at>>>()
  for (const [width, height] of [[320, 640], [768, 1024], [1024, 768], [1280, 720], [1920, 1080], [2560, 1440], [2880, 1620], [3840, 2160]]) {
    const size = await at(width, height)
    sizes.set(width, size)
    if (width <= 2880) expect(size.used, `used at ${width}`).toBeGreaterThan(0.9)
  }

  // Text is never smaller than usual. It grows on a large window, but not without end.
  expect([320, 768, 1024, 1280].map((width) => sizes.get(width)!.text)).toEqual([16, 16, 16, 16])
  expect(sizes.get(1920)!.text).toBeGreaterThan(18)
  expect(sizes.get(2560)!.text).toBeGreaterThan(sizes.get(1920)!.text)

  // 2880 is the largest it gets. On a wider window it is the same, in the middle.
  const [largest, wider] = [sizes.get(2880)!, sizes.get(3840)!]
  expect(largest.text).toBe(24)
  expect(wider.text).toBe(24)
  for (const panel of ['folders', 'files', 'details'] as const) {
    expect(wider[panel].width, panel).toBeCloseTo(largest[panel].width, 0)
  }
  expect(wider.folders.x).toBeCloseTo(3840 - (wider.details.x + wider.details.width), 0)

  // The panels grow too, and are side by side when there is room.
  for (const width of [1280, 1920, 2560, 3840]) {
    const { folders, files, details } = sizes.get(width)!
    expect(files.x, `at ${width}`).toBeGreaterThan(folders.x + folders.width)
    expect(details.x, `at ${width}`).toBeGreaterThan(files.x + files.width)
  }
  for (const panel of ['folders', 'files', 'details'] as const) {
    expect(sizes.get(1920)![panel].width, panel).toBeGreaterThan(sizes.get(1280)![panel].width * 1.2)
  }

  // Going back gives the same as before.
  expect((await at(1280, 720)).text).toBe(16)
})
