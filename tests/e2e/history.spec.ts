// Trip history (office#17) against the real database: a finished trip with
// the times at its stops, the stop filter, the CSV export, and that a driver
// gets neither the page nor other shifts' rows. All "e2e …", removed after.
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { DRIVER_STATE, OWNER_STATE } from './global-setup'
import { api, asUser, E2E_LABEL_PREFIX, E2E_LIVE_DRIVER_EMAIL, ensureStaff, OPERATOR_ID, select, tokenOf } from './local-supabase'

test.use({ storageState: OWNER_STATE })

const stamp = Date.now()
const bus = `${E2E_LABEL_PREFIX}履歴 ${stamp}`
const title = `${E2E_LABEL_PREFIX}遠足 ${stamp}`
const place = `${E2E_LABEL_PREFIX}校門 ${stamp}`
const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date(Date.now() - 86_400_000))
const at = (hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`).toISOString()
let tripId: string | undefined

test.beforeAll(async () => {
  const [vehicle] = await api('/rest/v1/vehicle', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ operator_id: OPERATOR_ID, name: bus }) }) as { id: string }[]
  const token = await tokenOf(OWNER_STATE)
  const owner = async (path: string, method: string, body: unknown) => {
    const res = await asUser(token, path, { method, headers: path.includes('select=') ? { Prefer: 'return=representation' } : {}, body: JSON.stringify(body) })
    const text = await res.text()
    expect(res.ok, `${path}: ${text}`).toBe(true)
    return text ? JSON.parse(text) : null
  }
  const [added] = await owner('/rest/v1/stop?select=id', 'POST', { operator_id: OPERATOR_ID, name: { ja: place }, location: 'SRID=4326;POINT(135.19 34.69)' })
  const [other] = await select<{ id: string }>('stop', `operator_id=eq.${OPERATOR_ID}&id=neq.${added.id}&select=id&limit=1`)
  const trip = await owner('/rest/v1/rpc/save_live_trip', 'POST', {
    p_operator_id: OPERATOR_ID, p_title: { ja: title }, p_vehicle_id: vehicle!.id, p_service_date: date,
    p_stops: [{ stop_sequence: 10, stop_id: other!.id, planned_departure: at('07:30') }, { stop_sequence: 20, stop_id: added.id, planned_arrival: at('07:50') }],
  })
  tripId = trip.id
  await owner(`/rest/v1/trip_instance?id=eq.${tripId}`, 'PATCH', { status: 'active', started_at: at('07:31') })
  // The engine's part: when the bus was at a stop.
  await api(`/rest/v1/stop_event?trip_instance_id=eq.${tripId}`, { method: 'DELETE' })
  await api('/rest/v1/stop_event', { method: 'POST', body: JSON.stringify([
    { operator_id: OPERATOR_ID, trip_instance_id: tripId, stop_sequence: 10, state: 'departed', arrived_at: at('07:25'), departed_at: at('07:31') },
    { operator_id: OPERATOR_ID, trip_instance_id: tripId, stop_sequence: 20, state: 'arrived', arrived_at: at('07:52'), departed_at: null },
  ]) })
  // Another driver's shift, so the driver below must not see the trip.
  await api('/rest/v1/shift', { method: 'POST', body: JSON.stringify({ operator_id: OPERATOR_ID, vehicle_id: vehicle!.id, vehicle_name: bus, started_by: await ensureStaff(E2E_LIVE_DRIVER_EMAIL, 'driver'), started_at: at('07:20'), ended_at: at('08:00'), ended_how: 'by_hand' }) })
  await owner(`/rest/v1/trip_instance?id=eq.${tripId}`, 'PATCH', { status: 'completed', ended_at: at('07:55') })
})

test.afterAll(async () => {
  const name = `eq.${encodeURIComponent(bus)}`
  await api(`/rest/v1/trip_track?vehicle_name=${name}`, { method: 'DELETE' })
  if (tripId) await api(`/rest/v1/trip_instance?id=eq.${tripId}`, { method: 'DELETE' })
  await api(`/rest/v1/shift?vehicle_name=${name}`, { method: 'DELETE' })
  await api(`/rest/v1/vehicle?name=${name}`, { method: 'DELETE' })
  await api(`/rest/v1/stop?operator_id=eq.${OPERATOR_ID}&name->>ja=eq.${encodeURIComponent(place)}`, { method: 'DELETE' })
})

test('when was the bus at the school gate yesterday?', async ({ page }) => {
  await page.goto('/history')
  await expect(page.getByRole('heading', { name: '運行履歴', exact: true })).toBeVisible()
  const trip = page.getByTestId('history-trip').filter({ hasText: title })
  await expect(trip).toContainText('07:31–07:55')
  await expect(trip).toContainText(bus)

  await page.getByTestId('history-stop').locator('input[role="combobox"]').fill(place)
  await page.getByRole('option', { name: place }).click()
  await expect(page.getByTestId('history-trip')).toHaveCount(1)
  await expect(trip.getByTestId('history-at-stop')).toHaveText(`${place} 07:52 着`)

  await trip.getByRole('button').first().click()
  await expect(trip.getByTestId('history-stop-row').first()).toContainText('07:25 着 07:31 発')

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('history-export').click()])
  const lines = (await readFile((await file.path())!, 'utf8')).trim().split('\r\n')
  expect(lines).toHaveLength(2)
  expect(lines[1]).toContain(`${date},${title},${bus},終了,${date} 07:31`)
  expect(lines[1]).toContain(`,2,${place},停車,${date} 07:52`)
})

test.describe('as a driver', () => {
  test.use({ storageState: DRIVER_STATE })

  test('no trip history', async ({ page }) => {
    await page.goto('/history')
    await expect(page).not.toHaveURL(/history/)
    const read = async (state: string) => (await asUser(await tokenOf(state), `/rest/v1/trip_track?trip_instance_id=eq.${tripId}&select=shift_id`)).json()
    expect(await read(OWNER_STATE)).toEqual([{ shift_id: expect.any(String) }])
    expect(await read(DRIVER_STATE)).toEqual([])
  })
})
