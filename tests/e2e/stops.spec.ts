// Stops on their own (office#50): create a stop on the Stops page, reuse
// stops when choosing a route's stops (the nearby-stop warning offers the
// existing stop instead of a new one), and delete a stop: refused while a
// route uses it (the routes are named), done once it is off the route.
// Delete a pattern (office#53): refused while a timetable trip uses it,
// done once the trip is gone; its stops stay.
// Routes and stops are labelled "e2e …" and deleted afterwards.
import { expect, test } from '@playwright/test'
import { clickMap } from './click-map'
import { api, asUser, E2E_LABEL_PREFIX, OPERATOR_ID, select, tokenOf } from './local-supabase'
import { OWNER_STATE } from './global-setup'

test.describe.configure({ mode: 'serial' })
test.use({ storageState: OWNER_STATE })

const run = Date.now()
const routeName = `${E2E_LABEL_PREFIX}停留所テスト ${run}`
const parkName = `${E2E_LABEL_PREFIX}公園前 ${run}`
const gateName = `${E2E_LABEL_PREFIX}校門 ${run}`
const SCHOOL_ID = 'd0000000-0000-4000-8000-000000000205'
let routeId = ''
let gateId = ''

const like = encodeURIComponent(`${E2E_LABEL_PREFIX}*`)
async function cleanUp() {
  // Routes first: their patterns are what keeps the stops in use.
  await api(`/rest/v1/route?name->>ja=like.${like}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
  await api(`/rest/v1/stop?name->>ja=like.${like}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
}

async function asOwner(path: string, body: unknown) {
  const res = await asUser(await tokenOf(OWNER_STATE), path, {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(body),
  })
  expect(res.ok, await res.clone().text()).toBe(true)
  return (await res.json())[0]
}

/** The pattern's stops in order, as saved. */
async function patternStops(): Promise<string[]> {
  const patterns = await select<{ id: string }>('trip_pattern', `route_id=eq.${routeId}&select=id`)
  expect(patterns).toHaveLength(1)
  const rows = await select<{ stop_id: string }>('pattern_stop', `pattern_id=eq.${patterns[0]!.id}&select=stop_id&order=stop_sequence`)
  return rows.map(r => r.stop_id)
}

async function stopIdByName(name: string): Promise<string | undefined> {
  const rows = await select<{ id: string }>('stop', `operator_id=eq.${OPERATOR_ID}&name->>ja=eq.${encodeURIComponent(name)}&select=id`)
  return rows[0]?.id
}

test.beforeAll(async () => {
  await cleanUp()
  routeId = (await asOwner('/rest/v1/route?select=id', { operator_id: OPERATOR_ID, name: { ja: routeName }, active: true })).id
  // About 20 m from 学校 (seed): the nearby warning should name both.
  gateId = (await asOwner('/rest/v1/stop?select=id', { operator_id: OPERATOR_ID, name: { ja: gateName }, location: 'SRID=4326;POINT(135.1882 34.7021)' })).id
})

test.afterAll(cleanUp)

test('create a stop on the Stops page', async ({ page }) => {
  await page.goto('/stops')
  await expect(page.getByRole('heading', { name: '停留所' })).toBeVisible()
  await expect(page.getByTestId('stop-list')).toContainText('学校')

  await page.getByTestId('new-stop').click()
  const dialog = page.getByTestId('stop-dialog')
  await dialog.getByTestId('i18n-ja').first().locator('input').fill(parkName)
  await dialog.getByTestId('i18n-en').first().locator('input').fill('Park')
  await expect(page.getByTestId('stop-save')).toBeDisabled()
  // A corner of the map: away from the seeded stops.
  await clickMap(page, 'stop-dialog', 0.1, 0.1)
  await expect(page.getByTestId('stop-pin')).toBeVisible()
  await page.getByTestId('stop-save').click()
  await expect(dialog).toBeHidden()

  const [row] = await select<{ id: string, name: unknown }>('stop', `operator_id=eq.${OPERATOR_ID}&name->>ja=eq.${encodeURIComponent(parkName)}&select=id,name`)
  expect(row!.name).toEqual({ ja: parkName, en: 'Park' })
  const [loc] = await select<{ location: string | null }>('stop_location', `id=eq.${row!.id}&select=location`)
  expect(loc!.location).toBeTruthy()
  await expect(page.getByTestId('stop-details')).toContainText(parkName)
  await expect(page.getByTestId('stop-details')).toContainText('まだどの路線もこの停留所に止まりません')
})

test('choose a route\'s stops from the list; a new stop next to an existing one offers that one', async ({ page }) => {
  await page.goto(`/routes/${routeId}`)
  await page.getByTestId('pick-stops').click()
  const dialog = page.getByTestId('pattern-dialog')
  await expect(dialog).toBeVisible()

  // An existing stop from the nearest-first list.
  await page.getByTestId('nearest-stops').getByText('学校', { exact: true }).click()
  // "Create a new stop": the map opens at 学校; a click there names 学校 and
  // the e2e gate ~20 m away, and the gate is taken instead of a new stop.
  await page.getByTestId('pattern-new-stop').click()
  const stopDialog = page.getByTestId('stop-dialog')
  await stopDialog.getByTestId('i18n-ja').first().locator('input').fill(`${E2E_LABEL_PREFIX}重複 ${run}`)
  await clickMap(page, 'stop-dialog', 0.5, 0.5)
  const warning = page.getByTestId('nearby-warning')
  await expect(warning).toContainText('近くにすでに停留所があります')
  await expect(warning).toContainText('学校')
  await warning.locator('div', { hasText: gateName }).last().getByRole('button', { name: 'この停留所を使う' }).click()
  await expect(stopDialog).toBeHidden()

  // The stop made on the Stops page too.
  await page.getByTestId('nearest-stops').getByText(parkName).click()

  const rows = page.getByTestId('pattern-edit-stops').locator('tbody tr')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(1)).toContainText(gateName)
  await rows.nth(1).locator('input').fill('3')
  await rows.nth(2).locator('input').fill('10')
  await page.getByTestId('pattern-save').click()
  await expect(dialog).toBeHidden()

  const parkId = await stopIdByName(parkName)
  expect(await patternStops()).toEqual([SCHOOL_ID, gateId, parkId])
  // Nothing new was made for the duplicate.
  expect(await stopIdByName(`${E2E_LABEL_PREFIX}重複 ${run}`)).toBeUndefined()
  const table = page.getByTestId('pattern-stops').locator('tbody tr')
  await expect(table).toHaveCount(3)
  await expect(table.nth(2)).toContainText('10分')

  // The Stops page now names the route for the gate.
  await page.goto(`/stops?stop=${gateId}`)
  await expect(page.getByTestId('stop-routes')).toContainText(routeName)
})

test('a stop that a route uses cannot be deleted; once off the route it can', async ({ page }) => {
  const parkId = (await stopIdByName(parkName))!
  await page.goto(`/stops?stop=${parkId}`)
  await page.getByTestId('stop-delete').click()
  const inUse = page.getByTestId('stop-in-use')
  await expect(inUse).toContainText('この停留所は削除できません')
  await expect(inUse).toContainText(routeName)
  await inUse.getByRole('button', { name: '閉じる' }).click()
  expect(await stopIdByName(parkName)).toBe(parkId)

  // Take it off the route (the other stops stay, renumbered in place).
  await page.goto(`/routes/${routeId}`)
  await page.getByTestId('edit-stops').click()
  const rows = page.getByTestId('pattern-edit-stops').locator('tbody tr')
  await expect(rows).toHaveCount(3)
  await rows.nth(2).getByRole('button', { name: 'この経路から外す' }).click()
  await page.getByTestId('pattern-save').click()
  await expect(page.getByTestId('pattern-dialog')).toBeHidden()
  expect(await patternStops()).toEqual([SCHOOL_ID, gateId])

  await page.goto(`/stops?stop=${parkId}`)
  await page.getByTestId('stop-delete').click()
  await page.getByRole('dialog').getByRole('button', { name: '削除' }).click()
  await expect(page.getByText('削除しました')).toBeVisible()
  expect(await stopIdByName(parkName)).toBeUndefined()
})

test('a pattern that a timetable trip uses cannot be deleted; once the trip is gone it can', async ({ page }) => {
  const [pattern] = await select<{ id: string }>('trip_pattern', `route_id=eq.${routeId}&select=id`)
  const [calendar] = await select<{ id: string }>('service_calendar', `operator_id=eq.${OPERATOR_ID}&select=id&limit=1`)
  const trip = await asOwner('/rest/v1/trip?select=id', { operator_id: OPERATOR_ID, pattern_id: pattern!.id, service_calendar_id: calendar!.id, start_time: 23 * 3600 })

  await page.goto(`/routes/${routeId}`)
  await page.getByTestId('edit-stops').click()
  await page.getByTestId('pattern-delete').click()
  const inUse = page.getByTestId('pattern-in-use')
  await expect(inUse).toContainText('この経路は削除できません')
  await expect(inUse).toContainText('時刻表の便 1 本')
  expect(await select('trip_pattern', `id=eq.${pattern!.id}&select=id`)).toHaveLength(1)

  // The link opens the Schedule page on this pattern; the trip is deleted
  // there (the warning says its past records go too).
  await inUse.getByRole('link', { name: '時刻表を開く' }).click()
  await expect(page).toHaveURL(new RegExp(`/schedule\\?pattern=${pattern!.id}$`))
  const row = page.locator('tr', { hasText: '23:00' })
  await expect(row).toHaveCount(1)
  await row.getByRole('button', { name: '削除' }).click()
  const confirmTrip = page.getByRole('dialog').filter({ hasText: '過去の分も含む' })
  await expect(confirmTrip).toBeVisible()
  await confirmTrip.getByRole('button', { name: '削除' }).click()
  await expect(page.locator('tr', { hasText: '23:00' })).toHaveCount(0)
  expect(await select('trip', `id=eq.${trip.id}&select=id`)).toEqual([])

  await page.goto(`/routes/${routeId}`)
  await page.getByTestId('edit-stops').click()
  await page.getByTestId('pattern-delete').click()
  await expect(page.getByRole('dialog').filter({ hasText: '経路「' })).toContainText('停留所そのものは残ります')
  await page.getByRole('dialog').filter({ hasText: '経路「' }).getByRole('button', { name: '削除' }).click()
  await expect(page.getByTestId('pattern-dialog')).toBeHidden()
  await expect(page.getByTestId('pick-stops')).toBeVisible()
  expect(await select('trip_pattern', `route_id=eq.${routeId}&select=id`)).toEqual([])
  expect(await stopIdByName(gateName)).toBe(gateId)
})

