// The kinds of live trip (office#18) against the real database: along a
// route, and from a start to a destination. Trips are labelled "e2e …" and
// removed afterwards.
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { OWNER_STATE } from './global-setup'
import { api, asUser, deleteTestLiveTrips, E2E_LABEL_PREFIX, OPERATOR_ID, select, tokenOf, VEHICLE_ID } from './local-supabase'

test.describe.configure({ mode: 'serial' })
test.use({ storageState: OWNER_STATE })
test.afterAll(deleteTestLiveTrips)

const tomorrow = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date(Date.now() + 86_400_000))
const jst = (hhmm: string) => new Date(`${tomorrow()}T${hhmm}:00+09:00`).toISOString()

async function choose(page: Page, field: Locator, search: string, option: string | RegExp) {
  await field.locator('input[role="combobox"]').fill(search)
  await page.getByRole('option', { name: option }).first().click()
}
async function newTrip(page: Page, title: string) {
  await page.goto('/')
  await page.getByTestId('new-live-trip').click()
  const dialog = page.getByTestId('live-trip-dialog')
  await dialog.getByTestId('i18n-ja').first().locator('input').fill(title)
  await dialog.getByTestId('live-date').locator('input').fill(tomorrow())
  return dialog
}
const saved = async (title: string) => (await select<{ id: string, pattern_id: string | null, route_id: string | null, not_before: string | null, planned_start: string | null }>(
  'trip_instance', `title->>ja=eq.${encodeURIComponent(title)}&select=id,pattern_id,route_id,not_before,planned_start`))[0]!

test('an extra run along a route', async ({ page }) => {
  const [pattern] = await select<{ id: string, route_id: string, name: string }>('trip_pattern', `operator_id=eq.${OPERATOR_ID}&shape_id=not.is.null&archived_at=is.null&select=id,route_id,name&order=name&limit=1`)
  const title = `${E2E_LABEL_PREFIX}増便 ${Date.now()}`
  const dialog = await newTrip(page, title)
  await dialog.getByTestId('live-kind-route').click()
  await expect(dialog.getByTestId('live-stop-row')).toHaveCount(0)
  await choose(page, dialog.getByTestId('live-pattern'), pattern!.name, new RegExp(pattern!.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  // Riders of the route see it, so it needs its departure time.
  await expect(dialog.getByTestId('live-times-needed')).toBeVisible()
  await expect(dialog.getByTestId('live-save')).toBeDisabled()
  await dialog.getByTestId('live-start').locator('input').fill('15:00')
  await dialog.getByTestId('live-save').click()
  await expect(dialog).toBeHidden()

  const trip = await saved(title)
  expect(trip).toMatchObject({ pattern_id: pattern!.id, route_id: pattern!.route_id })
  expect(new Date(trip.planned_start!).toISOString()).toBe(jst('15:00'))
  expect(trip.not_before).toBeNull()
  expect(await select('trip_instance_stop', `trip_instance_id=eq.${trip.id}&select=stop_id`)).toEqual([])

  // Edited: the route is fixed, the time can change.
  const row = page.getByTestId('live-trips').locator('tbody tr').filter({ hasText: title })
  await expect(row.getByTestId('live-trip-stops')).toContainText('路線どおり')
  await expect(row.getByTestId('live-trip-times')).toContainText('15:00 出発予定')
  await row.getByTestId('edit-live-trip').click()
  await expect(dialog.getByTestId('live-pattern').locator('input[role="combobox"]')).toBeDisabled()
  await dialog.getByTestId('live-start').locator('input').fill('15:20')
  await dialog.getByTestId('live-save').click()
  await expect(dialog).toBeHidden()
  const again = await saved(title)
  expect(again.pattern_id).toBe(pattern!.id)
  expect(new Date(again.planned_start!).toISOString()).toBe(jst('15:20'))
})

test('from a start to a destination, shared with an audience', async ({ page }) => {
  const title = `${E2E_LABEL_PREFIX}遠足 ${Date.now()}`
  const dialog = await newTrip(page, title)
  await dialog.getByTestId('live-kind-ends').click()
  const rows = dialog.getByTestId('live-stop-row')
  await choose(page, rows.nth(0).getByTestId('live-stop'), '北野坂', /北野/)
  await choose(page, rows.nth(1).getByTestId('live-stop'), '三宮', /三宮/)
  // For staff only, it can be saved without times.
  await expect(dialog).toContainText('スタッフだけに表示されます')
  await expect(dialog.getByTestId('live-save')).toBeEnabled()
  await dialog.getByTestId('live-audience').first().getByRole('checkbox').first().check()
  await expect(dialog.getByTestId('live-times-needed')).toBeVisible()
  await expect(dialog.getByTestId('live-save')).toBeDisabled()
  await rows.nth(0).getByTestId('live-departure').locator('input').fill('9:00')
  await rows.nth(1).getByTestId('live-arrival').locator('input').fill('11:30')
  await dialog.getByTestId('live-save').click()
  await expect(dialog).toBeHidden()

  const trip = await saved(title)
  const stops = await select<{ planned_arrival: string | null, planned_departure: string | null }>('trip_instance_stop', `trip_instance_id=eq.${trip.id}&select=planned_arrival,planned_departure&order=stop_sequence`)
  expect(stops.map(s => [s.planned_arrival, s.planned_departure].map(x => x && new Date(x).toISOString()))).toEqual([[null, jst('09:00')], [jst('11:30'), null]])
  // It opens as the same kind.
  await page.getByTestId('live-trips').locator('tbody tr').filter({ hasText: title }).getByTestId('edit-live-trip').click()
  await expect(dialog.getByTestId('live-kind-ends').locator('input').or(dialog.locator('input[data-testid="live-kind-ends"]'))).toBeChecked()
})

test('a bus outside its trips is off duty', async ({ page }) => {
  const id = crypto.randomUUID()
  const now = new Date()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(now)
  const before = await select('vehicle_state', `vehicle_id=eq.${VEHICLE_ID}&select=*`)
  await api('/rest/v1/vehicle_state?on_conflict=vehicle_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ vehicle_id: VEHICLE_ID, operator_id: OPERATOR_ID, recorded_at: now.toISOString(), phase: 'off_duty', last_trip_ended_at: now.toISOString(), location: null, trip_instance_id: null, at_stop_id: null, speed_kmh: null, heading: null, accuracy_m: null }),
  })
  try {
    const [stop] = await select<{ id: string }>('stop', `operator_id=eq.${OPERATOR_ID}&select=id&limit=1`)
    const res = await asUser(await tokenOf(OWNER_STATE), '/rest/v1/rpc/save_live_trip', {
      method: 'POST',
      body: JSON.stringify({ p_operator_id: OPERATOR_ID, p_title: { ja: `${E2E_LABEL_PREFIX}運行外 ${id}` }, p_vehicle_id: VEHICLE_ID, p_service_date: today, p_stops: [{ stop_id: stop!.id, stop_sequence: 10 }] }),
    })
    expect(res.status).toBe(200)
    // Cancelled, so no trip of the bus is due.
    const cancel = await asUser(await tokenOf(OWNER_STATE), `/rest/v1/trip_instance?id=eq.${(await res.json()).id}`, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) })
    expect(cancel.ok).toBe(true)
    await page.goto('/')
    await expect(page.getByTestId('off-duty').first()).toContainText('運行外（前の便は')
  }
  finally {
    await api(`/rest/v1/vehicle_state?vehicle_id=eq.${VEHICLE_ID}`, { method: 'DELETE' })
    if (before.length > 0) await api('/rest/v1/vehicle_state', { method: 'POST', body: JSON.stringify(before[0]) })
  }
})
