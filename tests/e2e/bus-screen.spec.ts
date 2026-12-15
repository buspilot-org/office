// Bus screens (office#131, server#269): an owner makes a one-time code for a
// bus, a screen redeems it through the bus-screen-sign-in function, the list
// shows the screen and never lists it as a driver, and the owner disconnects
// it. Vehicles are labelled "e2e …" and removed afterwards (the screen's
// sign-in goes with them).
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { api, E2E_LABEL_PREFIX, OPERATOR_ID, PUBLISHABLE_KEY, select, SUPABASE_URL } from './local-supabase'
import { OWNER_STATE } from './global-setup'

test.describe.configure({ mode: 'serial' })
test.use({ storageState: OWNER_STATE })

const stamp = Date.now()
const busName = `${E2E_LABEL_PREFIX}5号車 ${stamp}`
const stoppedName = `${E2E_LABEL_PREFIX}5号車 stopped ${stamp}`
const CODE = /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/

async function cleanUp() {
  await api(`/rest/v1/vehicle?name=like.${encodeURIComponent(`${E2E_LABEL_PREFIX}5号車*`)}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
}

async function vehicleId(): Promise<string> {
  const [row] = await select<{ id: string }>('vehicle', `name=eq.${encodeURIComponent(busName)}&select=id`)
  return row!.id
}

/** What Crew on the screen does: redeem the code with the publishable key only. */
async function redeem(code: string) {
  return fetch(`${SUPABASE_URL}/functions/v1/bus-screen-sign-in`, {
    method: 'POST',
    headers: { 'apikey': PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  })
}

test.beforeAll(async () => {
  await cleanUp()
  await api('/rest/v1/vehicle', {
    method: 'POST',
    body: JSON.stringify([
      { operator_id: OPERATOR_ID, name: busName, active: true },
      { operator_id: OPERATOR_ID, name: stoppedName, active: false },
    ]),
  })
})

test.afterAll(cleanUp)

const row = (page: Page, name = busName) => page.getByTestId('vehicles-table').locator('tr', { hasText: name })

async function openScreen(page: Page) {
  await page.goto('/vehicles')
  await expect(page.getByRole('heading', { name: '車両', exact: true })).toBeVisible()
  await row(page).getByTestId('bus-screen-action').click()
  const dialog = page.getByTestId('bus-screen')
  await expect(dialog).toBeVisible()
  return dialog
}

test('a code connects a screen; the screen is listed, not as a driver, and can be disconnected', async ({ page }) => {
  // No screen yet: opening makes a code at once.
  let dialog = await openScreen(page)
  const code = (await dialog.getByTestId('bus-screen-code').textContent())!.trim()
  expect(code).toMatch(CODE)
  await expect(dialog.getByTestId('bus-screen-expires')).toContainText(/(29|30) 分/)
  await expect(row(page).getByTestId('vehicle-bus-screen')).toHaveCount(0)

  const res = await redeem(code)
  expect(res.status).toBe(200)
  // The same code works only once.
  expect((await redeem(code)).status).toBe(400)

  // Closing reloads the list: the bus has a screen, and no driver.
  await dialog.getByRole('button', { name: '完了' }).click()
  await expect(row(page).getByTestId('vehicle-bus-screen')).toHaveText(/バス用画面/)
  await expect(row(page).getByTestId('vehicle-drivers').locator('.v-chip')).toHaveCount(0)
  const [screen] = await select<{ user_id: string }>('bus_screen', `vehicle_id=eq.${await vehicleId()}&select=user_id`)
  expect(screen).toBeTruthy()
  await row(page).getByTestId('assign-drivers').click()
  await expect(page.getByRole('dialog')).not.toContainText(screen!.user_id.slice(0, 8))
  await page.keyboard.press('Escape')

  // With a screen, opening shows it and makes no code until asked.
  dialog = await openScreen(page)
  await expect(dialog.getByTestId('bus-screen-connected')).toBeVisible()
  await expect(dialog.getByTestId('bus-screen-code')).toHaveCount(0)
  await dialog.getByTestId('bus-screen-disconnect').click()
  await page.getByRole('button', { name: '使えなくする', exact: true }).click()
  await expect(page.getByTestId('bus-screen')).toBeHidden()
  await expect(row(page).getByTestId('vehicle-bus-screen')).toHaveCount(0)
  expect(await select('bus_screen', `vehicle_id=eq.${await vehicleId()}&select=user_id`)).toEqual([])
})

test('a stopped vehicle without a screen offers no bus screen', async ({ page }) => {
  await page.goto('/vehicles')
  await expect(row(page, stoppedName)).toBeVisible()
  await expect(row(page, stoppedName).getByTestId('bus-screen-action')).toHaveCount(0)
})
