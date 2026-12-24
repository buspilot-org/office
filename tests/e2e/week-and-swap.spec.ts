// The weekly plan (office#202) and the quick swap (office#203) against the
// real database: a regular shift fills the days, one day changed by hand
// stays, a spare bus takes over the day's trip, and deleting the weekly shift
// clears the rest. Needs server migrations 20270304100000 and 20270305100000.
// All "e2e …", removed after.
import { expect, test, type Page } from '@playwright/test'
import { DRIVER_STATE, E2E_LIVE_DRIVER_NAME, OWNER_STATE } from './global-setup'
import { api, asUser, E2E_LABEL_PREFIX, markOperatorSeen, OPERATOR_ID, select, tokenOf } from './local-supabase'

test.use({ storageState: OWNER_STATE })

const stamp = Date.now()
const bus = `${E2E_LABEL_PREFIX}週 ${stamp}`
const spare = `${E2E_LABEL_PREFIX}代車 ${stamp}`
const note = `${E2E_LABEL_PREFIX}week ${stamp}`
const day = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date(Date.now() + n * 86_400_000))
let busId: string
let spareId: string
let tripId: string | undefined

test.beforeAll(async () => {
  // On a fresh database the driver has never opened the operator, and their name is not shown yet.
  await markOperatorSeen(await tokenOf(DRIVER_STATE))
  const rows = await api('/rest/v1/vehicle', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify([bus, spare].map(name => ({ operator_id: OPERATOR_ID, name }))) }) as { id: string, name: string }[]
  busId = rows.find(r => r.name === bus)!.id
  spareId = rows.find(r => r.name === spare)!.id
  // A trip on the bus tomorrow, for the swap.
  const stops = await select<{ id: string }>('stop', `operator_id=eq.${OPERATOR_ID}&select=id&order=id&limit=2`)
  const at = (hhmm: string) => new Date(`${day(1)}T${hhmm}:00+09:00`).toISOString()
  const res = await asUser(await tokenOf(OWNER_STATE), '/rest/v1/rpc/save_live_trip', { method: 'POST', body: JSON.stringify({
    p_operator_id: OPERATOR_ID, p_title: { ja: note }, p_vehicle_id: busId, p_service_date: day(1),
    p_stops: [{ stop_sequence: 10, stop_id: stops[0]!.id, planned_departure: at('23:55') }, { stop_sequence: 20, stop_id: stops[1]!.id, planned_arrival: at('23:59') }],
  }) })
  expect(res.ok, await res.clone().text()).toBe(true)
  tripId = (await res.json()).id
})

test.afterAll(async () => {
  const like = `note=like.${encodeURIComponent(`${note}*`)}`
  await api(`/rest/v1/planned_shift?${like}`, { method: 'DELETE' })
  await api(`/rest/v1/weekly_shift?${like}`, { method: 'DELETE' })
  if (tripId) await api(`/rest/v1/trip_instance?id=eq.${tripId}`, { method: 'DELETE' })
  await api(`/rest/v1/vehicle?id=in.(${busId},${spareId})`, { method: 'DELETE' })
})

const shots = process.env.E2E_SCREENSHOT_DIR
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` })
}
const planned = () => select<{ service_date: string, vehicle_id: string | null, changed_by_hand: boolean }>('planned_shift', `note=eq.${encodeURIComponent(note)}&select=service_date,vehicle_id,changed_by_hand&order=service_date`)

test('a weekly shift fills the days, one day is swapped, the rest follows the plan', async ({ page }) => {
  await page.goto('/dispatch')
  await page.getByTestId('plan-week').click()
  await expect(page.getByRole('heading', { name: '毎週の予定', exact: true })).toBeVisible()

  await expect(page.locator('.v-navigation-drawer .v-list-item--active')).toHaveText('配車')

  const dialog = page.getByTestId('weekly-shift-dialog')
  const choose = async (id: string, name: string) => {
    await dialog.getByTestId(id).locator('input[role="combobox"]').fill(name)
    await page.getByRole('option', { name }).click()
  }
  await page.getByTestId('week-new').first().click()
  // Monday to Friday are chosen; the weekend too, so every day counts.
  await dialog.getByTestId('week-days').getByRole('button', { name: '土' }).click()
  await dialog.getByTestId('week-days').getByRole('button', { name: '日' }).click()
  await choose('week-person', E2E_LIVE_DRIVER_NAME)
  await choose('week-vehicle', bus)
  await dialog.getByTestId('week-start').locator('input').fill('23:50')
  await dialog.getByTestId('week-end').locator('input').fill('25:10')
  await dialog.getByTestId('week-holidays').locator('input').uncheck()
  await dialog.getByTestId('week-note').locator('textarea').first().fill(note)
  await expect(dialog.getByTestId('week-dialog-warnings')).toContainText('まだこの車両の乗務を始められません')
  await shot(page, 'week-dialog')
  await dialog.getByTestId('week-save').click()
  await expect(dialog).toBeHidden()
  const weekly = page.getByTestId('weekly-shift').filter({ hasText: note })
  await expect(weekly).toContainText('23:50–25:10')
  await shot(page, 'week')
  await expect.poll(async () => (await planned()).map(p => p.service_date)).toEqual(expect.arrayContaining([day(1), day(13)]))

  // Tomorrow the bus stays in the depot: the spare one takes over.
  await page.goto('/dispatch')
  await page.getByTestId('plan-next').click()
  const tomorrow = page.getByTestId('planned-shift').filter({ hasText: note })
  await expect(tomorrow.getByTestId('plan-from-week')).toBeVisible()
  await api('/rest/v1/planned_shift_trip', { method: 'POST', body: JSON.stringify({ operator_id: OPERATOR_ID, trip_instance_id: tripId, planned_shift_id: (await select<{ id: string }>('planned_shift', `note=eq.${encodeURIComponent(note)}&service_date=eq.${day(1)}&select=id`))[0]!.id }) })
  await tomorrow.getByTestId('plan-swap-one').click()
  const swap = page.getByTestId('swap-dialog')
  await swap.getByTestId('swap-kind-vehicle').click()
  await swap.getByTestId('swap-from').locator('.v-field').click()
  await page.getByRole('option', { name: bus }).click()
  await swap.getByTestId('swap-to').locator('input[role="combobox"]').fill(spare)
  await page.getByRole('option', { name: spare }).click()
  await shot(page, 'swap')
  await swap.getByTestId('swap-save').click()
  await expect(swap).toBeHidden()
  await expect(tomorrow).toContainText(spare)
  await expect(tomorrow.getByTestId('plan-from-week')).toContainText('この日だけ変更済み')
  await shot(page, 'day')
  expect((await select<{ vehicle_id: string }>('trip_instance', `id=eq.${tripId}&select=vehicle_id`))[0]!.vehicle_id).toBe(spareId)

  // Deleting the weekly shift: the changed day stays, and it says which.
  await page.getByTestId('plan-week').click()
  await weekly.getByTestId('week-edit').click()
  await dialog.getByTestId('week-delete').click()
  await page.getByRole('dialog').filter({ hasText: 'この毎週の予定を削除しますか' }).getByRole('button', { name: '削除' }).last().click()
  await expect(weekly).toHaveCount(0)
  await expect(page.getByText('次の日は、この日だけの変更があるため')).toBeVisible()
  // Today's may have begun already.
  expect((await planned()).filter(p => p.service_date > day(0))).toEqual([{ service_date: day(1), vehicle_id: spareId, changed_by_hand: true }])
})
