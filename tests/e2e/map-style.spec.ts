// office#43: the route map loads the Buspilot style for the screen language
// and colours, from buspilot.org only (tiles via the style), under the
// production CSP. Changing either switches the style without a reload, and
// our route layers come back on top.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { E2E_LOGIN_EMAIL } from './local-supabase'
import { signIn } from './sign-in'

const shots = process.env.SCREENSHOTS === '1'
const STYLES = 'https://buspilot.org/maps/styles/'

async function shot(page: Page, name: string) {
  if (!shots) return
  // Tiles and labels settle.
  await page.waitForTimeout(2500)
  await page.locator('.route-map').screenshot({ path: `docs/screenshots/${name}.png` })
}

/** Waits until the map has loaded this style and drawn our route layers on it. */
async function expectStyle(page: Page, styles: string[], name: string) {
  await expect.poll(() => styles.at(-1)).toBe(`${STYLES}${name}.json`)
  await expect(page.locator('.route-map canvas')).toBeVisible()
  await expect(page.locator('.route-map .maplibregl-ctrl-attrib')).toContainText('OpenStreetMap')
  await expectControls(page, name.endsWith('-dark'))
}

// office#47: the zoom buttons and the attribution use the brand surface and
// text colours of the screen colours, not MapLibre's white. The expected
// colours are --bp-surface / --bp-text of app/assets/brand/tokens.css.
const SURFACE = { light: 'rgb(255, 255, 255)', dark: 'rgb(22, 36, 39)' }
const TEXT = { light: 'rgb(27, 38, 51)', dark: 'rgb(238, 243, 243)' }

async function expectControls(page: Page, dark: boolean) {
  const mode = dark ? 'dark' : 'light'
  const css = (selector: string, property: string) =>
    page.locator(`.route-map ${selector}`).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property)
  await expect.poll(() => css('.maplibregl-ctrl-group', 'background-color')).toBe(SURFACE[mode])
  await expect.poll(() => css('.maplibregl-ctrl-attrib', 'background-color')).toBe(SURFACE[mode])
  await expect.poll(() => css('.maplibregl-ctrl-attrib', 'color')).toBe(TEXT[mode])
  // The icons are masks in the text colour, without MapLibre's dark images on top.
  await expect.poll(() => css('.maplibregl-ctrl-zoom-in .maplibregl-ctrl-icon', 'background-color')).toBe(TEXT[mode])
  await expect.poll(() => css('.maplibregl-ctrl-zoom-in .maplibregl-ctrl-icon', 'background-image')).toBe('none')
  await expect.poll(() => css('.maplibregl-ctrl-zoom-out .maplibregl-ctrl-icon', 'background-image')).toBe('none')
  await expect.poll(() => css('.maplibregl-ctrl-attrib-button', 'background-image')).toBe('none')
  for (const icon of ['.maplibregl-ctrl-zoom-in .maplibregl-ctrl-icon', '.maplibregl-ctrl-zoom-out .maplibregl-ctrl-icon', '.maplibregl-ctrl-attrib-button::before']) {
    const [selector, pseudo] = icon.split('::')
    const mask = await page.locator(`.route-map ${selector}`).first().evaluate((el, p) => getComputedStyle(el, p ? `::${p}` : null).maskImage, pseudo)
    expect(mask, icon).toContain('data:image/svg+xml')
  }
}

test('route map: Buspilot style by language and screen colours', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', e => problems.push(e.message))
  page.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text()) || (m.type() === 'error' && /route-|bp-|style/i.test(m.text()))) problems.push(m.text())
  })
  const styles: string[] = []
  const markers: string[] = []
  page.on('response', (r) => {
    if (r.url().includes('/markers/') && r.ok()) markers.push(new URL(r.url()).pathname)
  })
  const otherHosts = new Set<string>()
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.href.startsWith(STYLES)) styles.push(url.href)
    if (!['localhost', '127.0.0.1', 'buspilot.org', 'maps.karida.jp', 'tile.openstreetmap.jp'].includes(url.hostname)) otherHosts.add(url.hostname)
  })

  await page.emulateMedia({ colorScheme: 'light' })
  await signIn(page, E2E_LOGIN_EMAIL)
  await page.goto('/routes')
  await page.getByRole('link', { name: /朝便A/ }).click()

  // Auto on a light system, Japanese.
  await expectStyle(page, styles, 'buspilot-ja')
  await shot(page, 'map-style-ja-light')

  // ダーク in the user menu: the dark style, no reload.
  await page.getByTestId('account-menu').click()
  await page.getByRole('radio', { name: /^ダーク/ }).click()
  await page.keyboard.press('Escape')
  await expectStyle(page, styles, 'buspilot-ja-dark')
  // The marker images are added again for the new style, in their dark
  // variants. (Both chevron files load on every map since office#46, so
  // they prove nothing here.)
  await expect.poll(() => markers).toEqual(expect.arrayContaining(['/markers/start-dark.svg', '/markers/stop-dark.svg']))
  await shot(page, 'map-style-ja-dark')

  // English: the English dark style.
  await page.getByRole('button', { name: '言語' }).click()
  await page.getByRole('listitem').filter({ hasText: 'English' }).click()
  await expectStyle(page, styles, 'buspilot-en-dark')
  await shot(page, 'map-style-en-dark')

  // Light again.
  await page.getByTestId('account-menu').click()
  await page.getByRole('radio', { name: /^Light/ }).click()
  await page.keyboard.press('Escape')
  await expectStyle(page, styles, 'buspilot-en')
  await shot(page, 'map-style-en-light')

  expect([...otherHosts]).toEqual([])
  expect(problems).toEqual([])
})

test('route map: controls follow a dark system in Auto', async ({ page }) => {
  const styles: string[] = []
  page.on('request', (r) => {
    if (r.url().startsWith(STYLES)) styles.push(r.url())
  })
  await page.emulateMedia({ colorScheme: 'dark' })
  await signIn(page, E2E_LOGIN_EMAIL)
  await page.goto('/routes')
  await page.getByRole('link', { name: /朝便A/ }).click()
  await expectStyle(page, styles, 'buspilot-ja-dark')
})
