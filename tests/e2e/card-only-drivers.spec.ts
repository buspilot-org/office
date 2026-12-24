// Drivers without an email address (office#188, server#393): an owner adds
// one by name and makes the staff card right away; the driver signs in with
// it on a shared phone (as Crew does, through the card-sign-in function); the
// list says "no email". The driver and the phone are made here and deleted
// afterwards. Needs migration 20270302100000_card_only_drivers.sql and the
// add-driver, staff-card and card-sign-in Edge Functions.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { api, asUser, deleteUser, E2E_LABEL_PREFIX, OPERATOR_ID, PUBLISHABLE_KEY, select, SUPABASE_URL, tokenOf } from './local-supabase'
import { EDITOR_STATE, OWNER_STATE } from './global-setup'

test.describe.configure({ mode: 'serial' })
test.use({ storageState: OWNER_STATE })

const stamp = Date.now()
const driverName = `e2e メールなし ${stamp}`
const phoneName = `${E2E_LABEL_PREFIX}メールなし棚 ${stamp}`
let driverId = ''

async function call(name: string, body: unknown) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: { 'apikey': PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: res.status, body: await res.json() }
}

/** For a look at the screens: E2E_SCREENSHOT_DIR=<folder>. */
async function shot(page: Page, name: string) {
  if (!process.env.E2E_SCREENSHOT_DIR) return
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${process.env.E2E_SCREENSHOT_DIR}/${name}.png` })
}

test.afterAll(async () => {
  // By name, in case the answer with the ID never came.
  const people = await select('staff_profile', `display_name=eq.${encodeURIComponent(driverName)}&select=user_id`) as { user_id: string }[]
  for (const p of people) await deleteUser(p.user_id)
  await api(`/rest/v1/shared_phone?name=eq.${encodeURIComponent(phoneName)}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
})

test('an owner adds a driver by name, makes the card, and the driver signs in with it', async ({ page }) => {
  await page.goto('/drivers')
  await page.getByTestId('add-driver').click()
  const dialog = page.getByTestId('add-driver-dialog')
  await expect(dialog.getByTestId('add-driver-only')).toContainText('共用のスマートフォンでスタッフカードと暗証番号を使うときだけ')
  await expect(dialog.getByTestId('add-driver-save')).toBeDisabled()
  await dialog.getByTestId('add-driver-name').locator('input').fill(`  ${driverName} `)
  await shot(page, 'add-driver')
  const added = page.waitForResponse(r => r.url().endsWith('/functions/v1/add-driver') && r.request().method() === 'POST')
  await dialog.getByTestId('add-driver-save').click()
  driverId = (await (await added).json()).user_id
  expect(await select('staff_role', `user_id=eq.${driverId}&select=role,operator_id`)).toEqual([{ role: 'driver', operator_id: OPERATOR_ID }])

  // The card comes next, with this driver chosen.
  const choose = page.getByTestId('staff-card-choose')
  await expect(choose.locator(`[data-testid="staff-card-driver"][data-user-id="${driverId}"] input, input[data-user-id="${driverId}"]`)).toBeChecked()
  await shot(page, 'add-driver-card')
  const answer = page.waitForResponse(r => r.url().endsWith('/functions/v1/staff-card') && r.request().method() === 'POST')
  await page.getByTestId('staff-card-make-chosen').click()
  const card = (await (await answer).json()).card
  await expect(page.getByTestId('staff-card-result').getByTestId('staff-card-name')).toHaveText(driverName)
  await page.getByTestId('staff-card-done').click()
  await page.getByRole('button', { name: '閉じる' }).click()

  const row = page.locator(`[data-testid="staff-row"][data-user-id="${driverId}"]`)
  await expect(row).toContainText(driverName)
  await expect(row.getByTestId('staff-no-email')).toHaveText('メールなし')
  await expect(row.getByTestId('staff-email')).toHaveCount(0)
  await expect(row.getByTestId('staff-can-book')).toHaveCount(0)
  await row.scrollIntoViewIfNeeded()
  await shot(page, 'staff-no-email')

  const issued = await asUser(await tokenOf(OWNER_STATE), '/rest/v1/rpc/issue_shared_phone_code', { method: 'POST', body: JSON.stringify({ p_operator_id: OPERATOR_ID, p_name: phoneName }) })
  const phoneSecret = (await call('register-shared-phone', { code: (await issued.json()).code })).body.phone_secret
  const signedIn = await call('card-sign-in', { phone_secret: phoneSecret, card_secret: card.card_secret, start_code: card.start_code, new_pin: '2840' })
  expect(signedIn.status, signedIn.body.error).toBe(200)
  await page.reload()
  await expect(row.getByTestId('staff-card-chip')).toHaveAttribute('data-state', 'active')

  await row.getByTestId('edit-staff-card').click()
  await expect(page.getByTestId('staff-card-only')).toBeVisible()
  await shot(page, 'staff-card-only')
})

test.describe('an editor', () => {
  test.use({ storageState: EDITOR_STATE })
  test('sees "no email", but cannot add such a driver', async ({ page }) => {
    await page.goto('/drivers')
    await expect(page.locator(`[data-testid="staff-row"][data-user-id="${driverId}"]`).getByTestId('staff-no-email')).toBeVisible()
    await expect(page.getByTestId('add-driver')).toHaveCount(0)
  })
})

test('removing them says what adding them again means', async ({ page }) => {
  await page.goto('/drivers')
  const row = page.locator(`[data-testid="staff-row"][data-user-id="${driverId}"]`)
  await row.getByTestId('remove-staff').click()
  await expect(page.getByTestId('remove-card-only')).toContainText('別の人として扱われ')
  await page.getByRole('dialog').getByRole('button', { name: '削除', exact: true }).click()
  await expect(row).toHaveCount(0)
})
