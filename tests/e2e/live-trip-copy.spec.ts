// Copying a live trip with its way back, and adding a new place from the
// dialog (office#66), against the real database. Everything is labelled
// "e2e …" and removed afterwards.
import { expect, test } from '@playwright/test'
import { OWNER_STATE } from './global-setup'
import { api, asUser, deleteTestLiveTrips, E2E_LABEL_PREFIX, OPERATOR_ID, select, tokenOf, VEHICLE_ID } from './local-supabase'

test.use({ storageState: OWNER_STATE })

const day = (offset: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date(Date.now() + offset * 86_400_000))
const jst = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`).toISOString()
const place = `${E2E_LABEL_PREFIX}球場 ${Date.now()}`
const placeQuery = `name->>ja=like.${encodeURIComponent(`${place}*`)}&operator_id=eq.${OPERATOR_ID}`

test.afterAll(async () => {
  await deleteTestLiveTrips()
  await api(`/rest/v1/stop?${placeQuery}`, { method: 'DELETE' })
})

test('copy a trip to another day with a new place and the way back', async ({ page }) => {
  test.setTimeout(45_000)
  const title = `${E2E_LABEL_PREFIX}練習試合 ${Date.now()}`
  const stops = await select<{ id: string }>('stop', `operator_id=eq.${OPERATOR_ID}&select=id&order=id&limit=2`)
  const res = await asUser(await tokenOf(OWNER_STATE), '/rest/v1/rpc/save_live_trip', {
    method: 'POST',
    body: JSON.stringify({
      p_operator_id: OPERATOR_ID, p_title: { ja: title }, p_vehicle_id: VEHICLE_ID, p_service_date: day(1),
      p_stops: [
        { stop_id: stops[0]!.id, stop_sequence: 10, planned_departure: jst(day(1), '09:00') },
        { stop_id: stops[1]!.id, stop_sequence: 20, planned_arrival: jst(day(1), '11:30') },
      ],
    }),
  })
  expect(res.status).toBe(200)

  await page.goto('/')
  await page.getByTestId('live-trips').locator('tbody tr').filter({ hasText: title }).getByTestId('copy-live-trip').click()
  const dialog = page.getByTestId('live-trip-dialog')
  await expect(dialog.getByTestId('live-copy-hint')).toBeVisible()
  await dialog.getByTestId('live-date').locator('input').fill(day(8))

  // A new place becomes a stop and the last one of this trip.
  await dialog.getByTestId('live-kind-stops').click()
  await dialog.getByTestId('live-new-place').click()
  const stopDialog = page.getByTestId('stop-dialog')
  await stopDialog.getByTestId('i18n-ja').first().locator('input').fill(place)
  await expect(stopDialog.locator('.stop-map [data-idle="true"]')).toBeVisible()
  const box = (await stopDialog.locator('.stop-map canvas').boundingBox())!
  await page.mouse.click(box.x + box.width / 4, box.y + box.height / 4)
  await stopDialog.getByTestId('stop-save').click()
  await expect(stopDialog).toBeHidden()
  const rows = dialog.getByTestId('live-stop-row')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(2)).toContainText(place)
  await rows.nth(2).getByTestId('live-arrival').locator('input').fill('12:00')

  await dialog.getByTestId('live-with-return').locator('input').check()
  await dialog.getByTestId('live-return-departure').locator('input').fill('15:00')
  await dialog.getByTestId('live-save').click()
  await expect(dialog).toBeHidden()

  const [added] = await select<{ id: string }>('stop', `${placeQuery}&select=id`)
  const planned = async (name: string, date: string) => {
    const [trip] = await select<{ id: string }>('trip_instance', `title->>ja=eq.${encodeURIComponent(name)}&service_date=eq.${date}&select=id`)
    return (await select<{ stop_id: string, planned_arrival: string | null, planned_departure: string | null }>('trip_instance_stop', `trip_instance_id=eq.${trip!.id}&select=stop_id,planned_arrival,planned_departure&order=stop_sequence`))
      .map(s => [s.stop_id, ...[s.planned_arrival, s.planned_departure].map(x => x && new Date(x).toISOString())])
  }
  const [a, b, c] = [stops[0]!.id, stops[1]!.id, added!.id]
  expect(await planned(title, day(8))).toEqual([[a, null, jst(day(8), '09:00')], [b, jst(day(8), '11:30'), null], [c, jst(day(8), '12:00'), null]])
  expect(await planned(`${title}（帰り）`, day(8))).toEqual([[c, null, jst(day(8), '15:00')], [b, null, null], [a, null, null]])
  // The original is unchanged.
  expect(await planned(title, day(1))).toHaveLength(2)
  await expect(page.getByTestId('live-trips').locator('tbody tr').filter({ hasText: title })).toHaveCount(3)
})

test('copy last month\'s trip to a new destination', async ({ page }) => {
  test.setTimeout(45_000)
  const title = `${E2E_LABEL_PREFIX}先月の遠征 ${Date.now()}`
  const stops = await select<{ id: string }>('stop', `operator_id=eq.${OPERATOR_ID}&select=id&order=id&limit=2`)
  const res = await asUser(await tokenOf(OWNER_STATE), '/rest/v1/rpc/save_live_trip', {
    method: 'POST',
    body: JSON.stringify({
      p_operator_id: OPERATOR_ID, p_title: { ja: title }, p_vehicle_id: VEHICLE_ID, p_service_date: day(-30),
      p_stops: [
        { stop_id: stops[0]!.id, stop_sequence: 10, planned_departure: jst(day(-30), '09:00') },
        { stop_id: stops[1]!.id, stop_sequence: 20, planned_arrival: jst(day(-30), '11:30') },
      ],
    }),
  })
  expect(res.status, await res.clone().text()).toBe(200)

  await page.goto('/')
  await page.getByTestId('copy-past-trip').click()
  await page.getByTestId('past-search').locator('input').fill(title)
  await page.getByTestId('past-trip').click()
  const dialog = page.getByTestId('live-trip-dialog')
  await dialog.getByTestId('live-date').locator('input').fill(day(9))

  // Start and destination are both filled: the new place becomes the destination.
  const second = `${place} 2`
  await dialog.getByTestId('live-new-place').click()
  const stopDialog = page.getByTestId('stop-dialog')
  await stopDialog.getByTestId('i18n-ja').first().locator('input').fill(second)
  await expect(stopDialog.locator('.stop-map [data-idle="true"]')).toBeVisible()
  const box = (await stopDialog.locator('.stop-map canvas').boundingBox())!
  await page.mouse.click(box.x + box.width / 4, box.y + box.height / 4)
  await stopDialog.getByTestId('stop-save').click()
  await expect(stopDialog).toBeHidden()
  await expect(dialog.getByTestId('live-stop-row').nth(1)).toContainText(second)
  // A pointer resting on the "saved" message keeps it open, over the button.
  await page.mouse.move(5, 5)
  await dialog.getByTestId('live-save').click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('live-trips').locator('tbody tr').filter({ hasText: title })).toHaveCount(1)
})
