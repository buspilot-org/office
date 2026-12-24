// Shared phones (office#186, server#390): an owner names a phone and gets a
// QR code for this one phone, a phone registers with its code through the
// register-shared-phone function, the dialog says so, the list shows the
// phone, and the owner removes it. Phones are labelled "e2e …" and removed
// afterwards. Also: a server without shared phones.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { api, E2E_LABEL_PREFIX, OPERATOR_ID, PUBLISHABLE_KEY, select, SUPABASE_URL } from './local-supabase'
import { E2E_OWNER_NAME, EDITOR_STATE, OWNER_STATE } from './global-setup'

test.describe.configure({ mode: 'serial' })
test.use({ storageState: OWNER_STATE })

const phoneName = `${E2E_LABEL_PREFIX}棚 ${Date.now()}`

/** What Crew on the phone does: exchange the code, without a session. */
async function register(code: string) {
  return fetch(`${SUPABASE_URL}/functions/v1/register-shared-phone`, {
    method: 'POST',
    headers: { 'apikey': PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  })
}

test.afterAll(async () => {
  await api(`/rest/v1/shared_phone?name=like.${encodeURIComponent(`${E2E_LABEL_PREFIX}棚*`)}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
})

async function openShared(page: Page, path = '/drivers') {
  await page.goto(path)
  await page.getByTestId('connect-phone').click()
  const dialog = page.getByTestId('phone-setup')
  await expect(dialog.getByTestId('phone-setup-print')).toBeVisible()
  await dialog.getByTestId('phone-shelf').click()
  return dialog
}

test('a shared phone is registered with its own code, listed and removed', async ({ page }) => {
  const dialog = await openShared(page)
  await dialog.getByTestId('shared-phone-name').locator('input').fill(phoneName)
  await dialog.getByTestId('shared-phone-make').click()
  const qr = dialog.getByTestId('shared-phone-qr')
  await expect(qr.locator('svg')).toBeVisible()
  await expect(dialog).not.toContainText('貼っておけます')
  const payload = JSON.parse((await qr.getAttribute('data-payload'))!)
  expect(payload).toMatchObject({ t: 'buspilot-setup', v: 1, operatorId: OPERATOR_ID, phone: 'shelf' })

  const res = await register(payload.phoneCode)
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ name: phoneName, operator_id: OPERATOR_ID })
  await expect(dialog.getByTestId('shared-phone-registered')).toContainText(phoneName, { timeout: 10_000 })
  // Used once.
  expect((await register(payload.phoneCode)).status).toBe(400)
  await dialog.getByRole('button', { name: '完了' }).click()

  const row = page.getByTestId('shared-phone-row').filter({ hasText: phoneName })
  await expect(row).toContainText(E2E_OWNER_NAME)
  await row.getByTestId('shared-phone-remove').click()
  await page.getByRole('dialog').getByRole('button', { name: '削除' }).click()
  await expect(row).toHaveCount(0)
  expect(await select('shared_phone', `name=eq.${encodeURIComponent(phoneName)}&select=id`)).toEqual([])
})

test.describe('an editor', () => {
  test.use({ storageState: EDITOR_STATE })
  test('gets a code too, also from the Vehicles page', async ({ page }) => {
    const dialog = await openShared(page, '/vehicles')
    await dialog.getByTestId('shared-phone-name').locator('input').fill(phoneName)
    await dialog.getByTestId('shared-phone-make').click()
    const qr = dialog.getByTestId('shared-phone-qr')
    await expect(qr).toBeVisible()
    // Used, so that no open code is left; the phone goes in afterAll.
    expect((await register(JSON.parse((await qr.getAttribute('data-payload'))!).phoneCode)).status).toBe(200)
    await expect(dialog.getByTestId('shared-phone-registered')).toBeVisible({ timeout: 10_000 })
  })
})

test('a server without shared phones: no list, and the setup code as before', async ({ page }) => {
  await page.route('**/rest/v1/shared_phone*', route => route.fulfill({
    status: 404,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ code: 'PGRST205', message: 'Could not find the table \'public.shared_phone\' in the schema cache', details: null, hint: null }),
  }))
  const dialog = await openShared(page)
  const payload = JSON.parse((await dialog.getByTestId('phone-setup-qr').getAttribute('data-payload'))!)
  expect(payload.phone).toBe('shelf')
  expect(payload).not.toHaveProperty('phoneCode')
  await dialog.getByRole('button', { name: '完了' }).click()
  await expect(page.getByTestId('office-staff-list')).toBeVisible()
  await expect(page.getByTestId('shared-phones')).toHaveCount(0)
})
