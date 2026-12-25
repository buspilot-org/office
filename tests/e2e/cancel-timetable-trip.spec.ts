// office#225: tomorrow's timetable trips on the Today page, and cancelling one
// that has not started, against the real database. A driver sees the list
// without the action. The question names the driver, and the server tells the
// same one (server#513). All "e2e …", removed after.
import { expect, test } from '@playwright/test'
import { addDays } from '../../app/utils/calendar'
import { dateInTimeZone } from '../../app/utils/time'
import { DRIVER_STATE, E2E_LIVE_DRIVER_NAME, EDITOR_STATE } from './global-setup'
import { api, asUser, E2E_LABEL_PREFIX, E2E_LIVE_DRIVER_EMAIL, OPERATOR_ID, select, tokenOf, userIdOf, VEHICLE_ID } from './local-supabase'

const PATTERN_ID = 'd0000000-0000-4000-8000-000000000301'
const today = dateInTimeZone(new Date(), 'Asia/Tokyo')
const tomorrow = addDays(today, 1)
const ids = { calendar: crypto.randomUUID(), early: crypto.randomUUID(), late: crypto.randomUUID(), earlyRun: crypto.randomUUID(), lateRun: crypto.randomUUID(), shift: crypto.randomUUID() }
/** As the editor (RLS applies): the secret key may not run the title check. */
async function insert(table: string, rows: unknown) {
  const res = await asUser(await tokenOf(EDITOR_STATE), `/rest/v1/${table}`, { method: 'POST', body: JSON.stringify(rows) })
  expect(res.ok, await res.clone().text()).toBe(true)
}
/** The signed-in user's id, from the token. */
const userOf = (token: string) => (JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as { sub: string }).sub
const statusOf = async (id: string) => (await select<{ status: string }>('trip_instance', `id=eq.${id}&select=status`))[0]?.status
let assigned = false

test.beforeAll(async () => {
  await insert('service_calendar', { id: ids.calendar, operator_id: OPERATOR_ID, name: `${E2E_LABEL_PREFIX}明日`, weekdays: 127, start_date: tomorrow, end_date: tomorrow })
  const trip = (id: string, start: number) => ({ id, operator_id: OPERATOR_ID, pattern_id: PATTERN_ID, service_calendar_id: ids.calendar, start_time: start, vehicle_id: VEHICLE_ID })
  // Minutes no other trip has: 05:13 and, past midnight, 25:17.
  await insert('trip', [trip(ids.early, 5 * 3600 + 13 * 60), trip(ids.late, 25 * 3600 + 17 * 60)])
  await insert('trip_instance', [
    { id: ids.earlyRun, operator_id: OPERATOR_ID, service_date: tomorrow, kind: 'scheduled', trip_id: ids.early },
    { id: ids.lateRun, operator_id: OPERATOR_ID, service_date: tomorrow, kind: 'scheduled', trip_id: ids.late },
  ])
  const driver = await userIdOf(E2E_LIVE_DRIVER_EMAIL)
  const has = await select('driver_vehicle', `user_id=eq.${driver}&vehicle_id=eq.${VEHICLE_ID}&select=user_id`)
  if (has.length === 0) {
    await insert('driver_vehicle', { operator_id: OPERATOR_ID, user_id: driver, vehicle_id: VEHICLE_ID })
    assigned = true
  }
  // The early trip is planned for the driver; the late one for nobody.
  await insert('planned_shift', { id: ids.shift, operator_id: OPERATOR_ID, service_date: tomorrow, user_id: driver, vehicle_id: VEHICLE_ID, starts_at: `${tomorrow}T05:00:00+09:00`, ends_at: `${tomorrow}T07:00:00+09:00` })
  await insert('planned_shift_trip', { operator_id: OPERATOR_ID, planned_shift_id: ids.shift, trip_instance_id: ids.earlyRun })
})

test.afterAll(async () => {
  await api(`/rest/v1/crew_notice?trip_instance_id=in.(${ids.earlyRun},${ids.lateRun})`, { method: 'DELETE' })
  await api(`/rest/v1/planned_shift?id=eq.${ids.shift}`, { method: 'DELETE' })
  await api(`/rest/v1/trip_instance?id=in.(${ids.earlyRun},${ids.lateRun})`, { method: 'DELETE' })
  await api(`/rest/v1/trip?id=in.(${ids.early},${ids.late})`, { method: 'DELETE' })
  await api(`/rest/v1/service_calendar?id=eq.${ids.calendar}`, { method: 'DELETE' })
  if (assigned) await api(`/rest/v1/driver_vehicle?user_id=eq.${await userIdOf(E2E_LIVE_DRIVER_EMAIL)}&vehicle_id=eq.${VEHICLE_ID}`, { method: 'DELETE' })
})

test.describe('as a driver', () => {
  test.use({ storageState: DRIVER_STATE })
  test('sees tomorrow\'s trips without the action', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('tomorrow-trip').filter({ hasText: '05:13' })).toContainText('予定')
    await expect(page.getByTestId('cancel-trip')).toHaveCount(0)
  })
})

test.describe('as an editor', () => {
  test.use({ storageState: EDITOR_STATE })
  test('cancels a trip of tomorrow, but not one that started meanwhile', async ({ page }) => {
    await page.goto('/')
    const early = page.getByTestId('tomorrow-trip').filter({ hasText: '05:13' })
    const late = page.getByTestId('tomorrow-trip').filter({ hasText: '25:17' })
    const dialog = page.getByRole('dialog').filter({ hasText: 'この便を運休にしますか？' })

    // Going back changes nothing.
    await early.getByTestId('cancel-trip').click()
    await expect(dialog).toContainText('05:13')
    await expect(dialog).toContainText('明日')
    await expect(dialog).toContainText('元に戻せません')
    await expect(dialog.getByTestId('cancel-crew')).toContainText(`${E2E_LIVE_DRIVER_NAME}さんに、Buspilot Crewでお知らせします。`)
    await dialog.getByRole('button', { name: '戻る' }).click()
    await expect(dialog).toBeHidden()
    expect(await statusOf(ids.earlyRun)).toBe('planned')

    await early.getByTestId('cancel-trip').click()
    await dialog.getByRole('button', { name: '運休にする' }).click()
    await expect(dialog).toBeHidden()
    await expect(early).toContainText('運休')
    await expect(early.getByTestId('cancel-trip')).toHaveCount(0)
    expect(await statusOf(ids.earlyRun)).toBe('cancelled')
    // Who cancelled it, and when, is recorded (office#227).
    const [ended] = await select<{ ended_by: string | null, ended_at: string | null }>('trip_instance', `id=eq.${ids.earlyRun}&select=ended_by,ended_at`)
    expect(ended!.ended_by).toBe(userOf(await tokenOf(EDITOR_STATE)))
    expect(Math.abs(Date.now() - Date.parse(ended!.ended_at!))).toBeLessThan(60_000)

    // The server told the driver the question named, and nobody else.
    const told = await select<{ user_id: string }>('crew_notice', `trip_instance_id=eq.${ids.earlyRun}&select=user_id`)
    expect(told).toEqual([{ user_id: await userIdOf(E2E_LIVE_DRIVER_EMAIL) }])

    // Past midnight the clock time is said too, and riders hear of it later.
    await late.getByTestId('cancel-trip').click()
    await expect(dialog).toContainText('01:17')
    await expect(dialog).toContainText('24時間を切ってから')
    await expect(dialog.getByTestId('cancel-crew')).toContainText('運転手が決まっていない')
    // The bus starts while the question is open: it keeps running.
    const started = await asUser(await tokenOf(EDITOR_STATE), `/rest/v1/trip_instance?id=eq.${ids.lateRun}`, { method: 'PATCH', body: JSON.stringify({ status: 'active', started_at: new Date().toISOString() }) })
    expect(started.ok, await started.clone().text()).toBe(true)
    await dialog.getByRole('button', { name: '運休にする' }).click()
    await expect(page.getByText('この便の状況が変わったため、運休にしていません')).toBeVisible()
    await expect(late).toContainText('運行中')
    expect(await statusOf(ids.lateRun)).toBe('active')
  })
})
