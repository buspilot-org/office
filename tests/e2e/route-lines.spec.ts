// The line of a pattern from one drive (office#219; needs server migration
// 20270316100000_route_recording.sql): the route and the schedule say that
// the bus is not shown yet, an owner plans a drive, Today says that it waits
// for a check, a drive that ended early points out the last stop, a moved
// stop makes the line load again, and "Use this line" sets it on both
// patterns with the same stops. The test plays the engine: it writes the
// positions and starts and ends the trip.
// Everything is labelled "e2e …" and deleted afterwards.
// SCREENSHOTS=1 writes docs/screenshots/route-line-*.png.
import { expect, test, type Page } from '@playwright/test'
import { api, asUser, E2E_LABEL_PREFIX, OPERATOR_ID, select, tokenOf } from './local-supabase'
import { OWNER_STATE } from './global-setup'

test.describe.configure({ mode: 'serial' })
test.use({ storageState: OWNER_STATE })

const shots = process.env.SCREENSHOTS === '1'
const run = Date.now()
const label = (s: string) => (shots ? `${E2E_LABEL_PREFIX}${s}` : `${E2E_LABEL_PREFIX}${s} ${run}`)
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date())
const like = encodeURIComponent(`${E2E_LABEL_PREFIX}*`)
const names = { ja: ['駅前', '市役所', '港'], en: ['Station', 'City hall', 'Harbour'] }
const at = (x: number, y: number) => `SRID=4326;POINT(${135.17 + x / 1000} ${34.69 + y / 1000})`
let routeId = ''
let vehicleId = ''
let stopIds: string[] = []
let outbound = ''
let morning = ''

async function owner<T>(path: string, body: unknown): Promise<T> {
  const res = await asUser(await tokenOf(OWNER_STATE), path, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(body) })
  expect(res.ok, await res.clone().text()).toBe(true)
  const json = await res.json()
  return Array.isArray(json) ? json[0] : json
}

async function patch(path: string, body: unknown) {
  const res = await asUser(await tokenOf(OWNER_STATE), path, { method: 'PATCH', body: JSON.stringify(body) })
  expect(res.ok, await res.clone().text()).toBe(true)
}

/** The lines made here: they stay in the database without their recordings and route. */
const usedLines = new Set<string>()
async function noteLines() {
  const rows = await select<{ shape_id: string }>('route_recording', `operator_id=eq.${OPERATOR_ID}&shape_id=not.is.null&select=shape_id,pattern:trip_pattern!inner(route!inner(name))&pattern.route.name->>ja=like.${like}`)
  for (const r of rows) usedLines.add(r.shape_id)
}

async function cleanUp() {
  // First: the recordings that name the lines go with their trips.
  await noteLines()
  const vehicles = await select<{ id: string }>('vehicle', `name=like.${like}&operator_id=eq.${OPERATOR_ID}&select=id`)
  for (const v of vehicles) {
    await api(`/rest/v1/trip_instance?vehicle_id=eq.${v.id}`, { method: 'DELETE' })
    await api(`/rest/v1/recent_position?vehicle_id=eq.${v.id}`, { method: 'DELETE' })
  }
  await api(`/rest/v1/route?name->>ja=like.${like}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
  for (const id of usedLines) await api(`/rest/v1/shape?id=eq.${id}`, { method: 'DELETE' })
  await api(`/rest/v1/stop?name->>ja=like.${like}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
  for (const v of vehicles) await api(`/rest/v1/vehicle?id=eq.${v.id}`, { method: 'DELETE' })
}

/**
 * The engine's part: the bus drives these points, one every 30 s, and the trip
 * ends. Each drive has its own hour: a track is all the bus's positions
 * between start and end.
 */
let hoursAgo = 5
async function drive(points: [number, number][]) {
  const [rec] = await select<{ trip_instance_id: string }>('route_recording', `pattern_id=eq.${outbound}&status=eq.recording&select=trip_instance_id`)
  const id = rec!.trip_instance_id
  const start = Date.now() - hoursAgo-- * 3_600_000
  const time = (i: number) => new Date(start + i * 30_000).toISOString()
  const trip = `/rest/v1/trip_instance?id=eq.${id}`
  await patch(trip, { status: 'active', started_at: time(0) })
  await api('/rest/v1/recent_position', { method: 'POST', body: JSON.stringify(points.map(([x, y], i) => ({
    operator_id: OPERATOR_ID, vehicle_id: vehicleId, fix_time: time(i), device_id: 'e2e', phase: 'on_trip', trip_instance_id: id, location: at(x, y),
  }))) })
  await patch(trip, { status: 'completed', ended_at: time(points.length) })
}

async function shot(page: Page, name: string) {
  if (!shots) return
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `docs/screenshots/route-line-${name}.png` })
}

async function planDrive(page: Page, button: string) {
  await page.getByTestId(button).click()
  const dialog = page.getByTestId('recording-plan')
  await expect(dialog).toContainText('利用者のアプリには、この走行は表示されません。')
  await dialog.getByTestId('recording-bus').click()
  await page.getByRole('option', { name: label('バス') }).click()
  await shot(page, 'plan')
  await page.getByTestId('recording-plan-save').click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('line-drive')).toContainText(`${label('バス')} · ${today()}`)
}

test.beforeAll(async () => {
  await cleanUp()
  vehicleId = (await owner<{ id: string }>('/rest/v1/vehicle?select=id', { operator_id: OPERATOR_ID, name: label('バス') })).id
  routeId = (await owner<{ id: string }>('/rest/v1/route?select=id', { operator_id: OPERATOR_ID, name: { ja: label('港線'), en: label('Harbour line') }, active: true })).id
  stopIds = []
  for (const [i, place] of [at(0, 0), at(8, 0), at(8, 6)].entries()) {
    stopIds.push((await owner<{ id: string }>('/rest/v1/stop?select=id', { operator_id: OPERATOR_ID, name: { ja: label(names.ja[i]!), en: label(names.en[i]!) }, location: place })).id)
  }
  const pattern = (name: string) => owner<string>('/rest/v1/rpc/save_pattern_stops', {
    p_pattern_id: null, p_route_id: routeId, p_name: name,
    p_stops: stopIds.map((id, i) => ({ stop_sequence: null, stop_id: id, arrival_offset: i * 300, departure_offset: i * 300 })),
  })
  outbound = await pattern('往路')
  morning = await pattern('朝の便')
})

test.afterAll(cleanUp)

test('the schedule says that the bus is not shown yet, and the route plans the drive', async ({ page }) => {
  await page.goto(`/schedule?pattern=${outbound}`)
  const note = page.getByTestId('schedule-line-missing')
  await expect(note).toContainText('バスの位置はまだ表示されません。一度走ると表示できます。')
  await shot(page, 'schedule')
  await note.getByRole('link').click()
  await expect(page).toHaveURL(new RegExp(`/routes/${routeId}\\?pattern=${outbound}`))
  await expect(page.getByTestId('line-missing')).toContainText('バスの位置はまだ表示されません。')
  await shot(page, 'missing')
  await planDrive(page, 'line-plan')
  await shot(page, 'planned')

  // Called off: nothing to check, and it can be planned again.
  await page.getByTestId('line-drive-end').click()
  await page.getByRole('dialog').getByRole('button', { name: '走行を取りやめる' }).click()
  await expect(page.getByTestId('line-drive')).toHaveCount(0)
  expect(await select('route_recording', `pattern_id=eq.${outbound}&select=status`)).toEqual([{ status: 'discarded' }])
  await planDrive(page, 'line-plan')

  // The bus leaves while the question is open (office#232): the drive goes on.
  await page.getByTestId('line-drive-end').click()
  const [rec] = await select<{ trip_instance_id: string }>('route_recording', `pattern_id=eq.${outbound}&status=eq.recording&select=trip_instance_id`)
  await patch(`/rest/v1/trip_instance?id=eq.${rec!.trip_instance_id}`, { status: 'active', started_at: new Date().toISOString() })
  await page.getByRole('dialog').getByRole('button', { name: '走行を取りやめる' }).click()
  // Notices are shown one after the other, 3 s each: those from above come first.
  await expect(page.getByText('この走行の状況が変わったため、何も変更していません。')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('line-drive-end')).toHaveText('走行を終える')
  expect(await select('trip_instance', `id=eq.${rec!.trip_instance_id}&select=status`)).toEqual([{ status: 'active' }])
})

test('a drive that ended early: Today finds it, and the last stop stands out', async ({ page }) => {
  // It stopped about 65 m before the last stop: no `problem` for the server.
  await drive([[0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [8, 2], [8, 4], [8, 5.4]])
  await page.goto('/')
  const item = page.getByTestId('line-to-check').filter({ hasText: label('港線') })
  await expect(item).toContainText('地図の線を確かめてください')
  await expect(page.getByText('現在、対応が必要なことはありません。')).toHaveCount(0)
  await shot(page, 'today')
  await item.getByRole('link').click()
  const dialog = page.getByTestId('recording-review')
  await expect(dialog.getByTestId('recording-far')).toContainText(label('港'))
  await expect(dialog.locator('[data-fit="far"]')).toHaveCount(1)
  await expect(dialog.locator('[data-fit="far"]')).toContainText(/6\d m/)
  await shot(page, 'far')
  await dialog.getByTestId('recording-discard').click()
  await page.getByRole('dialog').getByRole('button', { name: 'この線を使わない' }).last().click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('line-review')).toHaveCount(0)
  await expect(page.getByTestId('line-missing')).toBeVisible()
})

test('a missed stop, a line that changed, and the line in use on both patterns', async ({ page }) => {
  await page.goto(`/routes/${routeId}?pattern=${outbound}`)
  await planDrive(page, 'line-plan')
  await drive([[-3, 0], [0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [8, 2], [8, 4], [8, 6], [8, 8]])
  const moveStop = (place: string) => patch(`/rest/v1/stop?id=eq.${stopIds[1]}`, { location: place })

  // The second stop is somewhere else: the bus did not pass it.
  await moveStop(at(4, 4))
  await page.reload()
  await page.getByTestId('line-check').click()
  const dialog = page.getByTestId('recording-review')
  await expect(dialog.getByTestId('recording-problem')).toContainText('バスが通らなかった停留所があります。')
  await expect(dialog.locator('[data-fit="missed"]')).toContainText(label('市役所'))
  await expect(dialog.getByTestId('recording-use')).toBeDisabled()
  await shot(page, 'missed')
  await dialog.getByRole('button', { name: '閉じる' }).click()

  // Put right, looked at, and moved a little before "Use this line".
  await moveStop(at(8, 0))
  await page.getByTestId('line-check').click()
  await expect(dialog.getByTestId('recording-others')).toContainText('朝の便')
  await expect(dialog.locator('[data-fit="near"]')).toHaveCount(3)
  await shot(page, 'review')
  await moveStop(at(8.1, 0))
  await dialog.getByTestId('recording-use').click()
  await expect(dialog.getByTestId('recording-decision-problem')).toContainText('線が変わりました')
  await dialog.getByTestId('recording-use').click()
  await expect(dialog).toBeHidden()

  const patterns = await select<{ shape_id: string | null }>('trip_pattern', `id=in.(${outbound},${morning})&select=shape_id`)
  expect(patterns[0]!.shape_id).not.toBeNull()
  expect(patterns[1]!.shape_id).toBe(patterns[0]!.shape_id)
  await expect(page.getByTestId('line-missing')).toHaveCount(0)
  await expect(page.getByTestId('line-plan-again')).toContainText('地図の線を記録し直す')
  await shot(page, 'in-use')
  // The schedule no longer says it, without a page load in between.
  await page.getByRole('link', { name: '時刻表', exact: true }).click()
  await expect(page.getByTestId('trips-table')).toBeVisible()
  await expect(page.getByTestId('schedule-line-missing')).toHaveCount(0)
})

test('on a phone, in English and Japanese', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'buspilot_locale', value: 'en', url: baseURL! }])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/routes/${routeId}?pattern=${outbound}`)
  await page.getByTestId('line-plan-again').click()
  await expect(page.getByTestId('recording-plan')).toContainText('Riders don\'t see this drive in their app.')
  await page.getByTestId('recording-bus').click()
  await page.getByRole('option', { name: label('バス') }).click()
  await shot(page, 'plan-phone-en')
  await page.getByTestId('recording-plan-save').click()
  await expect(page.getByTestId('line-drive')).toContainText('Planned')
  await drive([[0, 0], [4, 0], [8.1, 0], [8, 3], [8, 5.4]])
  await page.reload()
  await shot(page, 'phone-en')
  await page.getByTestId('line-check').click()
  const dialog = page.getByTestId('recording-review')
  await expect(dialog.getByTestId('recording-far')).toContainText('Some stops are away from the line')
  await expect(dialog.getByTestId('recording-replaces')).toContainText('replaces the one in use now')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await shot(page, 'review-phone-en')
  await context.addCookies([{ name: 'buspilot_locale', value: 'ja', url: baseURL! }])
  await page.reload()
  await page.getByTestId('line-check').click()
  await expect(dialog.getByTestId('recording-far')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await shot(page, 'review-phone')
  await dialog.getByRole('button', { name: '閉じる' }).click()
  // A pattern with recordings of its line can be deleted, its recordings with it.
  await noteLines()
  expect(usedLines.size).toBeGreaterThan(0)
  const gone = await asUser(await tokenOf(OWNER_STATE), `/rest/v1/trip_pattern?id=eq.${outbound}`, { method: 'DELETE' })
  expect(gone.ok, await gone.clone().text()).toBe(true)
  expect(await select('route_recording', `pattern_id=eq.${outbound}&select=id`)).toEqual([])
})
