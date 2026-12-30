import { answer, expect, openTab, test, type Locator, type Page } from './test.ts'
import { attach, createFolder, newFolder, protect, uploadImage, uploaded } from './api/client.ts'

/** Text that is hard to read on what is behind it: less than 4.5 to 1. Switched off buttons do not count. */
function faintText(page: Page) {
  return page.evaluate(() => {
    const parse = (colour: string) => colour.match(/[\d.]+/g)!.map(Number)
    const light = (colour: string) => {
      const [red, green, blue] = parse(colour)
        .slice(0, 3)
        .map((part) => part / 255)
        .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue
    }
    const behind = (element: Element | null): string => {
      if (!element) return 'rgb(255, 255, 255)'
      const colour = getComputedStyle(element).backgroundColor
      return (parse(colour)[3] ?? 1) === 0 ? behind(element.parentElement) : colour
    }
    const checked = new Set<Element>(document.querySelectorAll('input:not([type=checkbox]), textarea, select'))
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      if (walker.currentNode.textContent?.trim()) checked.add(walker.currentNode.parentElement!)
    }
    const seen = [...checked].filter((element) => element.checkVisibility() && !element.closest(':disabled, script, style'))
    const faint = seen.flatMap((element) => {
      const [darker, lighter] = [light(getComputedStyle(element).color), light(behind(element))].sort((a, b) => a - b)
      const ratio = (lighter + 0.05) / (darker + 0.05)
      return ratio < 4.5 ? [`${element.textContent || element.tagName}: ${ratio.toFixed(1)}`] : []
    })
    return { faint, count: seen.length }
  })
}

const style = (locator: Locator, name: 'color' | 'backgroundColor') =>
  locator.evaluate((element, property) => getComputedStyle(element)[property], name)

const themes = [
  { scheme: 'light', page: 'rgb(250, 249, 252)', main: 'rgb(81, 65, 140)', chosen: 'rgb(214, 207, 235)' },
  { scheme: 'dark', page: 'rgb(29, 23, 56)', main: 'rgb(255, 217, 138)', chosen: 'rgb(81, 65, 140)' },
] as const

for (const theme of themes) {
  test(`has its own ${theme.scheme} colours, which are easy to read`, async ({ page, request }) => {
    const folder = await newFolder(request, 'colours')
    await createFolder(request, folder, 'inner')
    await uploadImage(request, folder, 'photo.png')
    await uploaded(request, folder, 'locked.txt')
    await protect(request, 'file', `${folder}/locked.txt`)
    await attach(request, `${folder}/photo.png`, 'rules.md', 'Keep it')
    await page.emulateMedia({ colorScheme: theme.scheme })
    await page.goto('/')
    await page.getByRole('button', { name: folder.slice(1), exact: true }).click()
    await page.getByRole('button', { name: 'photo.png' }).click()
    await page.getByRole('checkbox', { name: 'Select locked.txt' }).check()
    const details = page.getByRole('complementary', { name: 'File details' })
    const save = details.getByRole('button', { name: 'Save', exact: true })
    await expect(save).toBeVisible()

    await expect(page.locator('body')).toHaveCSS('background-color', theme.page)
    await expect(page.getByRole('row', { name: 'photo.png' })).toHaveCSS('background-color', theme.chosen)

    // What to press first, what deletes, and the rest can be told apart.
    await expect(save).toHaveCSS('background-color', theme.main)
    const close = details.getByRole('button', { name: 'Close', exact: true })
    const remove = details.getByRole('button', { name: 'Delete file' })
    expect(await style(close, 'backgroundColor')).not.toBe(theme.main)
    expect(await style(remove, 'color')).not.toBe(await style(close, 'color'))

    await close.focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(close).toBeFocused()
    await expect(close).toHaveCSS('outline-color', theme.main)
    await expect(close).toHaveCSS('outline-style', 'solid')

    const files = await faintText(page)
    expect(files.count).toBeGreaterThan(30)
    expect(files.faint).toEqual([])
    await page.screenshot({ path: `../_temporary/playwright/colours-${theme.scheme}.png`, fullPage: true })

    for (const tab of ['Attachments', 'Access'] as const) {
      await openTab(page, tab)
      expect((await faintText(page)).faint).toEqual([])
    }
    await details.getByRole('button', { name: 'Replace contents' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect((await faintText(page)).faint).toEqual([])
    await page.getByRole('button', { name: 'Cancel' }).click()

    await page.getByRole('checkbox', { name: 'Select locked.txt' }).uncheck()
    await details.getByRole('button', { name: 'Delete file' }).click()
    expect((await faintText(page)).faint).toEqual([])
    await answer(page, 'Move to trash')
    // It stays while the mouse is on it.
    await page.getByRole('group', { name: 'Message' }).hover()
    expect((await faintText(page)).faint).toEqual([])
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await page.getByRole('button', { name: 'photo.png' }).click()

    await page.getByRole('button', { name: 'Grid', exact: true }).click()
    await expect(page.getByRole('listitem').filter({ hasText: 'photo.png' })).toHaveCSS('background-color', theme.chosen)
    expect((await faintText(page)).faint).toEqual([])

    await page.getByRole('button', { name: /^Account of / }).click()
    await page.getByRole('menuitem', { name: 'Accounts' }).hover()
    expect((await faintText(page)).faint).toEqual([])
    await page.getByRole('menuitem', { name: 'Accounts' }).click()
    await expect(page.getByRole('table', { name: 'Accounts' })).toBeVisible()
    expect((await faintText(page)).faint).toEqual([])
    await page.screenshot({ path: `../_temporary/playwright/colours-accounts-${theme.scheme}.png` })
  })
}
