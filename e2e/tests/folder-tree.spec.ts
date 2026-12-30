import { arrowOf, expect, inTree, test, type Page } from './test.ts'
import { createFolder, newFolder, uploaded } from './api/client.ts'

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('look through the folder tree with the keyboard, and open a folder deep in it', async ({ page, request }) => {
  const top = await newFolder(request, 'tree')
  const name = top.slice(1)
  for (const [parent, child] of [['', '2025'], ['', '2026'], ['/2026', 'Spring'], ['/2026/Spring', 'Posters']]) {
    expect((await createFolder(request, `${top}${parent}`, child)).status()).toBe(201)
  }
  await uploaded(request, `${top}/2026/Spring`, 'deep.txt')
  await page.goto('/')

  await arrowOf(page, name).focus()
  await page.keyboard.press('Enter')
  await expect(arrowOf(page, name)).toHaveAttribute('aria-expanded', 'true')
  await expect(inTree(page, '2025')).toBeVisible()
  await expect(arrowOf(page, '2025')).toBeHidden()
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).not.toContainText(name)
  await arrowOf(page, '2026').click()
  await inTree(page, 'Spring').click()

  await expect(page.getByRole('button', { name: 'deep.txt' })).toBeVisible()
  await expect(inTree(page, 'Posters')).toBeVisible()
  await expect(inTree(page, 'Spring')).toHaveAttribute('aria-current', 'page')
  // On the path, what can be pressed looks like it, and the open folder does not.
  const path = page.getByRole('navigation', { name: 'Breadcrumb' })
  for (const step of ['All assets', name, '2026']) {
    const button = path.getByRole('button', { name: step, exact: true })
    await expect(button).toHaveCSS('border-top-style', 'solid')
    await expect(button).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
    await expect(button).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(button).toHaveCSS('cursor', 'pointer')
  }
  await expect(path.getByText('Spring')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.getByRole('checkbox', { name: 'Select folder 2026' }).check()
  await expect(page.getByRole('checkbox', { name: 'Select folder Posters' })).toBeChecked()
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 800 })
      expect(await overflow(page)).toBe(0)
      await inTree(page, 'Spring').scrollIntoViewIfNeeded()
      await page.screenshot({ path: `../_temporary/playwright/tree-${width}-${scheme}.png` })
    }
  }
})

test('a long and deep tree scrolls by itself, and shows the open folder', async ({ page, request }) => {
  const top = await newFolder(request, 'zz-long')
  for (let number = 10; number < 40; number++) await createFolder(request, top, `folder-${number}`)
  let deep = `${top}/folder-39`
  for (const name of ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']) {
    await createFolder(request, deep, name)
    deep += `/${name}`
  }
  await uploaded(request, deep, `${top.slice(1)}.txt`)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await inTree(page, top.slice(1)).click()
  await inTree(page, 'folder-39').click()

  // What is below the tree stays in reach.
  await expect(page.getByRole('button', { name: 'New folder', exact: true })).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Trash', exact: true })).toBeInViewport()

  for (const name of ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']) {
    await inTree(page, name).click()
  }
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await overflow(page), `at ${width}`).toBe(0)
    expect((await inTree(page, 'nine').boundingBox())!.width).toBeGreaterThan(80)
  }

  // Back through the path, the tree moves to that folder.
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('button', { name: top.slice(1) }).click()
  await expect(inTree(page, top.slice(1))).toBeInViewport()
  await expect(page.getByRole('checkbox', { name: `Select folder ${top.slice(1)}` })).toBeInViewport({ ratio: 0.9 })
  await page.screenshot({ path: '../_temporary/playwright/tree-long.png' })
})
