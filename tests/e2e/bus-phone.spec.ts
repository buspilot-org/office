// "Connect a phone that stays in this bus" (vehicle-app#34, server#50): the
// per-vehicle QR code, made on first use and replaced on request; a vehicle
// with another tracker asks first. Vehicles are labelled "e2e …" and removed
// afterwards.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { api, E2E_LABEL_PREFIX, OPERATOR_ID, select } from './local-supabase'
import { EDITOR_STATE, OWNER_STATE } from './global-setup'

test.describe.configure({ mode: 'serial' })
test.use({ storageState: OWNER_STATE })

const stamp = Date.now()
const busName = `${E2E_LABEL_PREFIX}2号車 ${stamp}`
const trackerName = `${E2E_LABEL_PREFIX}3号車 ${stamp}`
const signInName = `${E2E_LABEL_PREFIX}4号車 ${stamp}`
const PHONE_ID = /^bpv-[0-9a-f]{32}$/

async function cleanUp() {
  await api(`/rest/v1/vehicle?name=like.${encodeURIComponent(`${E2E_LABEL_PREFIX}*`)}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
}

async function deviceIdOf(name: string): Promise<string | null> {
  const [row] = await select<{ traccar_device_id: string | null }>('vehicle', `name=eq.${encodeURIComponent(name)}&select=traccar_device_id`)
  return row?.traccar_device_id ?? null
}

test.beforeAll(async () => {
  await cleanUp()
  await api('/rest/v1/vehicle', {
    method: 'POST',
    body: JSON.stringify([
      { operator_id: OPERATOR_ID, name: busName, sign_in_required: false, traccar_device_id: null },
      { operator_id: OPERATOR_ID, name: trackerName, sign_in_required: false, traccar_device_id: `E2E-TRACKER-${stamp}` },
      { operator_id: OPERATOR_ID, name: signInName, sign_in_required: true, traccar_device_id: null },
    ]),
  })
})

test.afterAll(cleanUp)

const row = (page: Page, name: string) => page.getByTestId('vehicles-table').locator('tr', { hasText: name })

async function openBusPhone(page: Page, name: string) {
  await page.goto('/vehicles')
  await expect(page.getByRole('heading', { name: '車両', exact: true })).toBeVisible()
  await row(page, name).getByTestId('connect-bus-phone').click()
  const dialog = page.getByTestId('bus-phone')
  await expect(dialog).toBeVisible()
  return dialog
}

async function payloadOf(page: Page) {
  const qr = page.getByTestId('bus-phone-qr')
  await expect(qr.locator('svg')).toBeVisible()
  return JSON.parse((await qr.getAttribute('data-payload'))!)
}

test('a vehicle without sign-in gets a QR code for its own phone; the code can be replaced', async ({ page }) => {
  const dialog = await openBusPhone(page, busName)
  // Built with NUXT_PUBLIC_POSITIONS_URL (playwright.config.ts).
  if (await dialog.getByTestId('bus-phone-problem').count() > 0) test.skip(true, 'console built without a position URL')
  const first = await payloadOf(page)
  expect(first).toMatchObject({ t: 'buspilot-fixed', v: 1, vehicleName: busName })
  expect(first.deviceId).toMatch(PHONE_ID)
  expect(first.positionsUrl).toMatch(/\/v1\/positions$/)
  expect(Object.keys(first).sort()).toEqual(['deviceId', 'operatorName', 'positionsUrl', 't', 'v', 'vehicleName'])
  expect(await deviceIdOf(busName)).toBe(first.deviceId)

  // The list says "phone in this bus", never the ID.
  await dialog.getByRole('button', { name: '完了' }).click()
  await expect(row(page, busName).getByTestId('vehicle-bus-phone')).toHaveText('スマートフォン用のコードあり')
  await expect(page.getByTestId('vehicles-table')).not.toContainText(first.deviceId)

  // Opening again shows the same code.
  await row(page, busName).getByTestId('connect-bus-phone').click()
  expect((await payloadOf(page)).deviceId).toBe(first.deviceId)

  // Replace: asks first, then a new code; the old one is gone.
  await page.getByTestId('bus-phone-replace').click()
  await expect(page.getByText('コードを作り直しますか？')).toBeVisible()
  await page.getByRole('button', { name: '作り直す', exact: true }).click()
  await expect.poll(async () => (await payloadOf(page)).deviceId).not.toBe(first.deviceId)
  const second = await payloadOf(page)
  expect(second.deviceId).toMatch(PHONE_ID)
  expect(await deviceIdOf(busName)).toBe(second.deviceId)
})

test('a vehicle with another tracker asks before switching to a phone', async ({ page }) => {
  const dialog = await openBusPhone(page, trackerName)
  await expect(dialog.getByTestId('bus-phone-other-tracker')).toBeVisible()
  await expect(dialog.getByTestId('bus-phone-qr')).toHaveCount(0)
  expect(await deviceIdOf(trackerName)).toBe(`E2E-TRACKER-${stamp}`)
  // Asks first: going back to the tracker needs the Buspilot team.
  await dialog.getByTestId('bus-phone-switch').click()
  await expect(page.getByText('スマートフォンに切り替えますか？')).toBeVisible()
  await page.getByRole('button', { name: 'キャンセル' }).click()
  expect(await deviceIdOf(trackerName)).toBe(`E2E-TRACKER-${stamp}`)
  await dialog.getByTestId('bus-phone-switch').click()
  await page.getByRole('button', { name: '切り替える', exact: true }).click()
  if (await dialog.getByTestId('bus-phone-problem').count() > 0) return
  const payload = await payloadOf(page)
  expect(payload.deviceId).toMatch(PHONE_ID)
  expect(await deviceIdOf(trackerName)).toBe(payload.deviceId)
  await expect(row(page, trackerName).getByTestId('vehicle-bus-phone')).toBeVisible()
})

test('vehicles that need sign-in have no bus phone button', async ({ page }) => {
  await page.goto('/vehicles')
  await expect(row(page, signInName)).toBeVisible()
  await expect(row(page, signInName).getByTestId('connect-bus-phone')).toHaveCount(0)
})

test.describe('editors', () => {
  test.use({ storageState: EDITOR_STATE })
  test('editors can show the code too', async ({ page }) => {
    await openBusPhone(page, busName)
    expect((await payloadOf(page)).deviceId).toBe(await deviceIdOf(busName))
  })
})
