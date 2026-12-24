// Staff cards (office#187, server#391): the button is off until the driver
// has opened Office themself once; an owner makes and prints a card, the
// driver signs in with it on a shared phone (as Crew does, through the
// card-sign-in function); Office shows the state and the log, explains why
// passkeys cannot be changed meanwhile, makes a new start code and cancels
// the card. The driver's account and the phone are made here and deleted
// afterwards. Needs migration 20270227100000_card_sign_in.sql and the
// staff-card and card-sign-in Edge Functions.
import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { api, asUser, AUTH_STORAGE_KEY, deleteUser, E2E_LABEL_PREFIX, ensureStaff, OPERATOR_ID, PUBLISHABLE_KEY, sessionFor, setStaffName, SUPABASE_URL, tokenOf } from './local-supabase'
import { EDITOR_STATE, OWNER_STATE } from './global-setup'

test.describe.configure({ mode: 'serial' })
test.use({ storageState: OWNER_STATE })

const stamp = Date.now()
const email = `e2e-card-${stamp}@demo.buspilot.test`
const driverName = `e2e カード ${stamp}`
const phoneName = `${E2E_LABEL_PREFIX}カード棚 ${stamp}`
let driverId = ''
let phoneSecret = ''
let card = { card_number: '', card_secret: '', start_code: '' }

async function call(name: string, body: unknown) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: { 'apikey': PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: res.status, body: await res.json() }
}

/** Office opened by the driver, who has signed in with an email code. */
async function asDriver(browser: Browser, origin: string): Promise<Page> {
  const session = await sessionFor(email)
  const context = await browser.newContext({
    locale: 'ja-JP',
    storageState: { cookies: [], origins: [{ origin, localStorage: [
      { name: AUTH_STORAGE_KEY, value: JSON.stringify(session) },
      { name: 'buspilot_operator', value: OPERATOR_ID },
    ] }] },
  })
  const page = await context.newPage()
  const marked = page.waitForResponse(r => r.url().endsWith('/rpc/mark_own_sign_in'))
  await page.goto('/')
  expect(await (await marked).json()).toBe(true)
  return page
}

/** For a look at the screens: E2E_SCREENSHOT_DIR=<folder>. */
async function shot(page: Page, name: string) {
  if (!process.env.E2E_SCREENSHOT_DIR) return
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${process.env.E2E_SCREENSHOT_DIR}/${name}.png` })
}

async function openCard(page: Page) {
  await page.goto('/drivers')
  await page.locator(`[data-testid="staff-row"][data-user-id="${driverId}"]`).getByTestId('edit-staff-card').click()
  const dialog = page.getByTestId('staff-card-dialog')
  await expect(dialog.getByTestId('staff-card-log')).toBeVisible()
  return dialog
}

test.beforeAll(async () => {
  driverId = await ensureStaff(email, 'driver')
  await setStaffName(driverId, driverName)
})
test.afterAll(async () => {
  await api(`/rest/v1/shared_phone?name=eq.${encodeURIComponent(phoneName)}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
  await deleteUser(driverId)
})

test('no card before the driver has signed in themself', async ({ page, browser, baseURL }) => {
  const dialog = await openCard(page)
  await expect(dialog.getByTestId('staff-card-make')).toBeDisabled()
  await expect(dialog.getByTestId('staff-card-not-yet')).toBeVisible()

  const own = await asDriver(browser, new URL(baseURL!).origin)
  await own.context().close()
  await openCard(page)
  await expect(dialog.getByTestId('staff-card-make')).toBeEnabled()
  await expect(dialog.getByTestId('staff-card-not-yet')).toHaveCount(0)
})

test('an owner makes and prints a card', async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => { document.body.dataset.printed = document.body.className }
  })
  await (await openCard(page)).getByTestId('staff-card-make').click()
  await shot(page, 'staff-card-choose')
  const answer = page.waitForResponse(r => r.url().endsWith('/functions/v1/staff-card') && r.request().method() === 'POST')
  await page.getByTestId('staff-card-make-chosen').click()
  card = (await (await answer).json()).card
  const result = page.getByTestId('staff-card-result')
  await expect(result.getByTestId('start-code')).toHaveText(`${card.start_code.slice(0, 3)} ${card.start_code.slice(3)}`)
  await expect(result.getByTestId('staff-card-name')).toHaveText(driverName)
  await expect(result.getByTestId('staff-card')).toContainText(card.card_number)
  // Never on the card.
  await expect(result.getByTestId('staff-card')).not.toContainText(card.start_code)

  if (process.env.E2E_SCREENSHOT_DIR) {
    await page.setViewportSize({ width: 390, height: 844 })
    await shot(page, 'staff-card-result-narrow')
    await page.setViewportSize({ width: 1280, height: 720 })
  }

  // The fourth place: second row, on the right.
  await result.getByTestId('staff-card-place').click()
  await page.getByRole('option', { name: /^4 番目/ }).click()
  await shot(page, 'staff-card-result')
  await result.getByTestId('staff-card-print').click()
  expect(await page.evaluate(() => document.body.dataset.printed)).toContain('printing-sheet')
  await page.emulateMedia({ media: 'print' })
  const printed = page.getByTestId('staff-card-print-sheet')
  const box = await printed.getByTestId('staff-card').boundingBox()
  const mm = 96 / 25.4
  expect(box!.width / mm).toBeCloseTo(91, 0)
  expect(box!.height / mm).toBeCloseTo(55, 0)
  expect(box!.x / mm).toBeCloseTo(14 + 91, 0)
  expect(box!.y / mm).toBeCloseTo(11 + 55, 0)
  const qr = await printed.getByTestId('staff-card-qr').boundingBox()
  // With its white margin; the code itself is over 25 mm (unit test).
  expect(qr!.width / mm).toBeCloseTo(33, 0)
  const pdf = await page.pdf({ preferCSSPageSize: true, ...(process.env.E2E_SCREENSHOT_DIR ? { path: `${process.env.E2E_SCREENSHOT_DIR}/staff-card.pdf` } : {}) })
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  await page.emulateMedia({ media: 'screen' })
  expect(await page.evaluate(() => document.body.classList.contains('printing-sheet'))).toBe(false)

  // Closing asks first; then nothing of the card is left on the page.
  await result.getByTestId('staff-card-done').click()
  await page.getByRole('button', { name: '閉じる' }).click()
  await expect(result).toHaveCount(0)
  await expect(page.getByTestId('staff-card-qr')).toHaveCount(0)
  expect(await page.content()).not.toContain(card.start_code)
  await expect(page.locator(`[data-testid="staff-row"][data-user-id="${driverId}"]`).getByTestId('staff-card-chip')).toHaveAttribute('data-state', 'not_used_yet')
})

test.describe('dark screen colours', () => {
  test.use({ colorScheme: 'dark' })
  // The answers are made up here: eleven drivers would need eleven sign-ins.
  test('eleven cards go on two sheets, also from a scrolled page', async ({ page }) => {
    const ids = Array.from({ length: 11 }, (_, i) => `e2e00000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`)
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    await page.addInitScript(() => { window.print = () => {} })
    await page.route('**/rest/v1/rpc/list_staff', async (route) => {
      const response = await route.fetch()
      const own = (await response.json() as { is_me: boolean }[]).filter(s => s.is_me)
      const drivers = ids.map((user_id, i) => ({ user_id, role: 'driver', display_name: `運転手 ${i + 1}`, email: null, is_me: false, signed_in: true, added_at: '2026-12-01T00:00:00Z' }))
      await route.fulfill({ response, json: [...own, ...drivers] })
    })
    await page.route('**/rest/v1/rpc/list_staff_cards', route => route.fulfill({ headers, json: ids.map(user_id => ({ user_id, can_make: true, state: 'none', card_number: null, made_at: null, start_code_expires_at: null, wait_until: null, last_used_at: null, wrong_pins_30_days: 0 })) }))
    let n = 0
    await page.route('**/functions/v1/staff-card', route => route.request().method() === 'OPTIONS'
      ? route.fulfill({ headers })
      : route.fulfill({ headers, json: { card: { id: 'x', card_number: `AB${10 + n++}`, card_secret: 'ABCDEFGHJKLMNPQRSTUVWXYZ23', start_code: '123456', start_code_expires_at: '2027-01-01T00:00:00Z' } } }))
    await page.goto('/drivers')
    // The last driver's button: the page is scrolled when the dialog opens.
    await page.getByTestId('edit-staff-card').last().click()
    expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).top))).toBeLessThan(-100)
    await page.getByTestId('staff-card-make').click()
    await page.getByTestId('staff-card-choose-all').click()
    await page.getByTestId('staff-card-make-chosen').click()
    await expect(page.getByTestId('staff-card-sheets')).toHaveText('用紙 2 枚')
    // A scrollbar that takes room, as on Windows: the dialog leaves space for it.
    await page.evaluate(() => document.documentElement.style.setProperty('--v-scrollbar-offset', '15px'))
    await page.getByTestId('staff-card-print').click()
    await page.emulateMedia({ media: 'print' })
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).paddingRight)).toBe('0px')
    // The start codes stay off the paper even if the dialog itself is printed.
    expect(await page.getByTestId('start-code').first().evaluate(e => getComputedStyle(e).display)).toBe('none')
    const sheets = page.getByTestId('staff-card-print-sheet').getByTestId('staff-card-sheet')
    expect((await sheets.first().boundingBox())!.y).toBe(0)
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)')
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, ...(process.env.E2E_SCREENSHOT_DIR ? { path: `${process.env.E2E_SCREENSHOT_DIR}/staff-cards-two-sheets.pdf` } : {}) })
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(2)
  })
})

test('the driver signs in with it on a shared phone; passkeys cannot be changed meanwhile', async ({ page, browser, baseURL }) => {
  const issued = await asUser(await tokenOf(OWNER_STATE), '/rest/v1/rpc/issue_shared_phone_code', { method: 'POST', body: JSON.stringify({ p_operator_id: OPERATOR_ID, p_name: phoneName }) })
  phoneSecret = (await call('register-shared-phone', { code: (await issued.json()).code })).body.phone_secret
  // The driver opens Office with an email code and adds a passkey, then uses the card.
  const own = await asDriver(browser, new URL(baseURL!).origin)
  const cdp = await own.context().newCDPSession(own)
  await cdp.send('WebAuthn.enable')
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  })
  await own.getByTestId('account-menu').click()
  await own.getByTestId('my-passkeys').click()
  await own.getByTestId('passkey-add').click()
  await expect(own.getByTestId('passkey-row')).toHaveCount(1)

  const cardRequest = { phone_secret: phoneSecret, card_secret: card.card_secret }
  const first = await call('card-sign-in', { ...cardRequest, start_code: card.start_code, new_pin: '2840' })
  expect(first.status, JSON.stringify(first.body)).toBe(200)
  expect((await call('card-sign-in', { ...cardRequest, pin: '1111' })).status).toBe(403)

  const dialog = await openCard(page)
  await expect(dialog.getByTestId('staff-card-chip')).toHaveAttribute('data-state', 'active')
  await expect(dialog.getByTestId('staff-card-wrong-pins')).toHaveText('1 回')
  await expect(dialog.getByTestId('staff-card-event').first()).toContainText('ちがう暗証番号')
  await expect(dialog.locator('[data-kind="signed_in"]')).toContainText(phoneName)
  await shot(page, 'staff-card-dialog')

  // The dialog has been open since before the card was used.
  await own.getByTestId('passkey-remove').click()
  await own.getByTestId('passkey-remove-confirm').click()
  await expect(own.getByTestId('passkey-message')).toContainText('スタッフカード')
  await expect(own.getByTestId('passkey-row')).toHaveCount(1)
  // The same for adding one, here as if on another device.
  await cdp.send('WebAuthn.clearCredentials', { authenticatorId })
  await own.getByTestId('passkey-add').click()
  await expect(own.getByTestId('passkey-message')).toContainText('スタッフカード')
  await expect(own.getByTestId('passkey-row')).toHaveCount(1)
  await own.context().close()
})

test.describe('an editor', () => {
  test.use({ storageState: EDITOR_STATE })
  test('makes a new start code, and cancels the card', async ({ page }) => {
    const dialog = await openCard(page)
    await dialog.getByTestId('staff-card-new-code').click()
    await page.getByRole('dialog').getByRole('button', { name: '新しい開始コード' }).last().click()
    const code = (await dialog.getByTestId('start-code').textContent())!.replace(' ', '')
    expect(code).toMatch(/^\d{6}$/)
    await expect(dialog.getByTestId('start-code-how')).toBeVisible()
    await shot(page, 'staff-card-new-code')
    // The old PIN no longer works, the card asks for the start code.
    expect((await call('card-sign-in', { phone_secret: phoneSecret, card_secret: card.card_secret })).body).toEqual({ next: 'start_code' })
    await dialog.getByTestId('staff-card-close').click()
    await page.getByRole('button', { name: '閉じる' }).last().click()
    await expect(dialog).toHaveCount(0)

    await openCard(page)
    await dialog.getByTestId('staff-card-cancel').click()
    await page.getByRole('button', { name: '無効にする', exact: true }).click()
    await expect(dialog.getByTestId('staff-card-chip')).toHaveAttribute('data-state', 'none')
    await expect(dialog.locator('[data-kind="card_cancelled"]')).toContainText('カードを無効にしました')
    expect((await call('card-sign-in', { phone_secret: phoneSecret, card_secret: card.card_secret })).body).toEqual({ error: 'card_not_valid' })
  })
})
