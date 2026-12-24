// The day plan (office#24) against the real database: plan a person, bus and
// trip for tomorrow, see a clash, change and delete it; a driver reads only
// their own plan and cannot open the page. All "e2e …", removed after.
import { expect, test } from '@playwright/test'
import { DRIVER_STATE, E2E_LIVE_DRIVER_NAME, OWNER_STATE } from './global-setup'
import { api, asUser, E2E_LABEL_PREFIX, markOperatorSeen, OPERATOR_ID, select, tokenOf } from './local-supabase'

test.use({ storageState: OWNER_STATE })

const stamp = Date.now()
const bus = `${E2E_LABEL_PREFIX}配車 ${stamp}`
const title = `${E2E_LABEL_PREFIX}送迎 ${stamp}`
const notePrefix = `${E2E_LABEL_PREFIX}note ${stamp}`
const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date(Date.now() + 86_400_000))
const at = (hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`).toISOString()
let tripId: string | undefined

test.beforeAll(async () => {
  // On a fresh database the driver has never opened the operator, and their name is not shown yet.
  await markOperatorSeen(await tokenOf(DRIVER_STATE))
  const [vehicle] = await api('/rest/v1/vehicle', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ operator_id: OPERATOR_ID, name: bus }) }) as { id: string }[]
  const stops = await select<{ id: string }>('stop', `operator_id=eq.${OPERATOR_ID}&select=id&order=id&limit=2`)
  const res = await asUser(await tokenOf(OWNER_STATE), '/rest/v1/rpc/save_live_trip', { method: 'POST', body: JSON.stringify({
    p_operator_id: OPERATOR_ID, p_title: { ja: title }, p_vehicle_id: vehicle!.id, p_service_date: date,
    p_stops: [{ stop_sequence: 10, stop_id: stops[0]!.id, planned_departure: at('07:20') }, { stop_sequence: 20, stop_id: stops[1]!.id, planned_arrival: at('08:05') }],
  }) })
  expect(res.ok, await res.clone().text()).toBe(true)
  tripId = (await res.json()).id
})

test.afterAll(async () => {
  await api(`/rest/v1/planned_shift?note=like.${encodeURIComponent(`${notePrefix}*`)}`, { method: 'DELETE' })
  if (tripId) await api(`/rest/v1/trip_instance?id=eq.${tripId}`, { method: 'DELETE' })
  await api(`/rest/v1/vehicle?name=eq.${encodeURIComponent(bus)}`, { method: 'DELETE' })
})

test('plan tomorrow: person, bus and trip, a clash, change and delete', async ({ page }) => {
  test.setTimeout(45_000)
  await page.goto('/dispatch')
  await expect(page.getByRole('heading', { name: '配車', exact: true })).toBeVisible()
  await page.getByTestId('plan-next').click()
  await expect(page.getByTestId('plan-open-trip').filter({ hasText: title })).toBeVisible()

  const dialog = page.getByTestId('planned-shift-dialog')
  const choose = async (id: string, name: string) => {
    await dialog.getByTestId(id).locator('input[role="combobox"]').fill(name)
    await page.getByRole('option', { name }).click()
  }
  await page.getByTestId('plan-new').click()
  await choose('plan-person', E2E_LIVE_DRIVER_NAME)
  await choose('plan-vehicle', bus)
  // The driver may not drive the new bus yet: said, not refused.
  await choose('plan-trips', title)
  // Several can be chosen, so the list stays open until the field is left.
  await dialog.getByTestId('plan-trips').locator('input[role="combobox"]').press('Tab')
  await expect(dialog.getByTestId('plan-start').locator('input')).toHaveValue('07:20')
  await expect(dialog.getByTestId('plan-end').locator('input')).toHaveValue('08:05')
  await expect(dialog.getByTestId('plan-dialog-warnings')).toContainText('まだこの車両の乗務を始められません')
  await dialog.getByTestId('plan-note').locator('textarea').first().fill(`${notePrefix} A`)
  await dialog.getByTestId('plan-save').click()
  await expect(dialog).toBeHidden()

  const first = page.getByTestId('planned-shift').filter({ hasText: `${notePrefix} A` })
  await expect(first).toContainText('07:20–08:05')
  await expect(first).toContainText(title)
  await expect(page.getByTestId('plan-open-trip').filter({ hasText: title })).toHaveCount(0)

  // The same bus again at the same time, nobody chosen yet.
  await page.getByTestId('plan-new').click()
  await choose('plan-vehicle', bus)
  await dialog.getByTestId('plan-start').locator('input').fill('8:00')
  await dialog.getByTestId('plan-end').locator('input').fill('12:00')
  await dialog.getByTestId('plan-note').locator('textarea').first().fill(`${notePrefix} B`)
  await expect(dialog.getByTestId('plan-dialog-warnings')).toContainText('車両は同じ時間に別の予定で使います')
  await dialog.getByTestId('plan-save').click()
  await expect(dialog).toBeHidden()
  await expect(first.getByTestId('plan-warnings')).toContainText('車両は同じ時間に別の予定で使います')

  // Moved to later, the clash is gone.
  const second = page.getByTestId('planned-shift').filter({ hasText: `${notePrefix} B` })
  await second.getByTestId('plan-edit').click()
  await dialog.getByTestId('plan-start').locator('input').fill('8:05')
  await dialog.getByTestId('plan-save').click()
  await expect(dialog).toBeHidden()
  await expect(second.getByTestId('plan-warnings')).toHaveCount(0)

  // Changed by someone else while the form is open: not overwritten.
  await second.getByTestId('plan-edit').click()
  const other = await asUser(await tokenOf(OWNER_STATE), `/rest/v1/planned_shift?note=eq.${encodeURIComponent(`${notePrefix} B`)}`, { method: 'PATCH', body: JSON.stringify({ ends_at: at('11:00') }) })
  expect(other.ok, await other.clone().text()).toBe(true)
  await dialog.getByTestId('plan-end').locator('input').fill('15:00')
  await dialog.getByTestId('plan-save').click()
  await expect(dialog).toBeHidden()
  await expect(second).toContainText('08:05–11:00')

  // Deleting a plan gives its trip back.
  await first.getByTestId('plan-edit').click()
  await dialog.getByTestId('plan-delete').click()
  await page.getByRole('dialog').filter({ hasText: 'この予定を削除しますか' }).getByRole('button', { name: '削除' }).last().click()
  await expect(first).toHaveCount(0)
  await expect(page.getByTestId('plan-open-trip').filter({ hasText: title })).toBeVisible()
})

test.describe('as a driver', () => {
  test.use({ storageState: DRIVER_STATE })

  test('no day plan, and nobody else\'s planned shifts', async ({ page }) => {
    const owner = await tokenOf(OWNER_STATE)
    const note = `${notePrefix} C`
    const added = await asUser(owner, '/rest/v1/planned_shift', { method: 'POST', body: JSON.stringify({ operator_id: OPERATOR_ID, service_date: date, starts_at: at('13:00'), ends_at: at('14:00'), note }) })
    expect(added.ok, await added.clone().text()).toBe(true)
    await page.goto('/dispatch')
    await expect(page).not.toHaveURL(/dispatch/)
    const read = async (token: string) => (await asUser(token, `/rest/v1/planned_shift?note=eq.${encodeURIComponent(note)}&select=note`)).json()
    expect(await read(owner)).toEqual([{ note }])
    expect(await read(await tokenOf(DRIVER_STATE))).toEqual([])
  })
})
