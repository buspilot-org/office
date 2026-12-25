// office#228: an extra (live) trip is cancelled only before it starts; a
// running one is ended by owners and editors. Against the real database. All
// "e2e …", removed after.
import { expect, test } from '@playwright/test'
import { addDays } from '../../app/utils/calendar'
import { dateInTimeZone } from '../../app/utils/time'
import { DRIVER_STATE, EDITOR_STATE } from './global-setup'
import { api, asUser, E2E_LABEL_PREFIX, E2E_LIVE_DRIVER_EMAIL, OPERATOR_ID, select, tokenOf, userIdOf, VEHICLE_ID } from './local-supabase'

const today = dateInTimeZone(new Date(), 'Asia/Tokyo')
const ids = { ahead: crypto.randomUUID(), late: crypto.randomUUID(), running: crypto.randomUUID(), driverAhead: crypto.randomUUID(), driverLate: crypto.randomUUID() }
const titles: Record<keyof typeof ids, string> = { ahead: '遠足', late: '出発前の便', running: '運行中の便', driverAhead: '運転手の便', driverLate: '運転手の出発前の便' }
/** As the editor (RLS applies): the secret key may not run the title check. */
async function asEditor(path: string, method: string, body: unknown) {
  const res = await asUser(await tokenOf(EDITOR_STATE), `/rest/v1/${path}`, { method, body: JSON.stringify(body) })
  expect(res.ok, await res.clone().text()).toBe(true)
}
const start = (id: string) => asEditor(`trip_instance?id=eq.${id}`, 'PATCH', { status: 'active', started_at: new Date().toISOString() })
const read = async (id: string) => (await select<{ status: string, ended_by: string | null, ended_at: string | null }>('trip_instance', `id=eq.${id}&select=status,ended_by,ended_at`))[0]!
/** The signed-in user's id, from the token. */
const userOf = (token: string) => (JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as { sub: string }).sub
let assigned = false

test.beforeAll(async () => {
  await asEditor('trip_instance', 'POST', (Object.keys(ids) as (keyof typeof ids)[]).map(k => ({
    id: ids[k], operator_id: OPERATOR_ID, kind: 'live', title: { ja: `${E2E_LABEL_PREFIX}${titles[k]}` }, vehicle_id: VEHICLE_ID, started_by: 'driver',
    // A driver cancels days ahead, without a shift.
    service_date: k === 'driverAhead' ? addDays(today, 3) : today,
  })))
  const driver = await userIdOf(E2E_LIVE_DRIVER_EMAIL)
  const has = await select('driver_vehicle', `user_id=eq.${driver}&vehicle_id=eq.${VEHICLE_ID}&select=user_id`)
  if (has.length === 0) {
    await asEditor('driver_vehicle', 'POST', { operator_id: OPERATOR_ID, user_id: driver, vehicle_id: VEHICLE_ID })
    assigned = true
  }
})

test.afterAll(async () => {
  await api(`/rest/v1/trip_instance?id=in.(${Object.values(ids).join()})`, { method: 'DELETE' })
  if (assigned) await api(`/rest/v1/driver_vehicle?user_id=eq.${await userIdOf(E2E_LIVE_DRIVER_EMAIL)}&vehicle_id=eq.${VEHICLE_ID}`, { method: 'DELETE' })
})

test.describe('as an editor', () => {
  test.use({ storageState: EDITOR_STATE })
  test('cancels a trip that has not started, not one that left meanwhile, and ends it then', async ({ page }) => {
    await page.goto('/')
    const row = (k: keyof typeof ids) => page.getByTestId('live-trips').locator('tbody tr').filter({ hasText: `${E2E_LABEL_PREFIX}${titles[k]}` })
    const cancel = page.getByRole('dialog').filter({ hasText: '臨時便を運休にしますか？' })
    const end = page.getByRole('dialog').filter({ hasText: 'この便の運行を終了しますか？' })

    await row('ahead').getByTestId('cancel-live-trip').click()
    await cancel.getByRole('button', { name: '運休にする' }).click()
    await expect(row('ahead')).toContainText('運休')
    // Who cancelled it, and when, is recorded.
    const cancelled = await read(ids.ahead)
    expect(cancelled).toMatchObject({ status: 'cancelled', ended_by: userOf(await tokenOf(EDITOR_STATE)) })
    expect(cancelled.ended_at).not.toBeNull()

    // The bus leaves while the question is open: it keeps running, and can be ended instead.
    await row('late').getByTestId('cancel-live-trip').click()
    await expect(cancel).toBeVisible()
    await start(ids.late)
    await cancel.getByRole('button', { name: '運休にする' }).click()
    await expect(page.getByText('この便の状況が変わったため、運休にしていません')).toBeVisible()
    expect(await read(ids.late)).toEqual({ status: 'active', ended_by: null, ended_at: null })
    await expect(row('late').getByTestId('cancel-live-trip')).toHaveCount(0)

    await row('late').getByTestId('end-live-trip').click()
    await expect(end).toContainText('運行中です')
    await end.getByRole('button', { name: '戻る' }).click()
    await expect(end).toBeHidden()
    expect((await read(ids.late)).status).toBe('active')
    await row('late').getByTestId('end-live-trip').click()
    await expect(end).toBeVisible()
    if (process.env.SCREENSHOTS === '1') await page.screenshot({ path: 'docs/screenshots/end-live-trip-ja.png', animations: 'disabled' })
    await end.getByRole('button', { name: '運行を終了する' }).click()
    await expect(page.getByText('運行を終了しました')).toBeVisible()
    await expect(row('late').getByTestId('end-live-trip')).toHaveCount(0)
    // It did run: not 運休, although it is stored as cancelled.
    await expect(row('late')).toContainText('途中で中止')
    expect(await read(ids.late)).toMatchObject({ status: 'cancelled', ended_by: userOf(await tokenOf(EDITOR_STATE)) })
  })
})

test.describe('as a driver', () => {
  test.use({ storageState: DRIVER_STATE })
  test('cancels trips ahead of time without a shift, never a running one', async ({ page }) => {
    await start(ids.running)
    await page.goto('/')
    const row = (k: keyof typeof ids) => page.getByTestId('live-trips').locator('tbody tr').filter({ hasText: `${E2E_LABEL_PREFIX}${titles[k]}` })
    const cancel = page.getByRole('dialog').filter({ hasText: '臨時便を運休にしますか？' })
    await expect(row('running')).toBeVisible()
    await expect(row('running').getByTestId('end-live-trip')).toHaveCount(0)
    await expect(row('running').getByTestId('cancel-live-trip')).toHaveCount(0)

    await row('driverAhead').getByTestId('cancel-live-trip').click()
    await cancel.getByRole('button', { name: '運休にする' }).click()
    // A later day's list only has the trips still to come.
    await expect(row('driverAhead')).toHaveCount(0)
    expect((await read(ids.driverAhead)).status).toBe('cancelled')

    await row('driverLate').getByTestId('cancel-live-trip').click()
    await expect(cancel).toBeVisible()
    await start(ids.driverLate)
    await cancel.getByRole('button', { name: '運休にする' }).click()
    await expect(page.getByText('この便の状況が変わったため、運休にしていません')).toBeVisible()
    expect((await read(ids.driverLate)).status).toBe('active')
  })
})
