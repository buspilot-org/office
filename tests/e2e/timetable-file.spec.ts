// A new timetable from a file (office#216; needs server migration
// 20270322100000_timetable_drafts.sql): a new route from CSV files, one stop
// placed on the map, the days of a kind of day said; and the current timetable
// downloaded and read back. Everything is labelled "e2e …" and deleted afterwards.
import { expect, test } from '@playwright/test'
import { clickMap } from './click-map'
import { api, E2E_LABEL_PREFIX, OPERATOR_ID, select } from './local-supabase'
import { OWNER_STATE } from './global-setup'

test.describe.configure({ mode: 'serial' })
test.use({ storageState: OWNER_STATE })

const run = Date.now()
const label = (s: string) => `${E2E_LABEL_PREFIX}${s} ${run}`
const like = encodeURIComponent(`${E2E_LABEL_PREFIX}*`)
const date = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date(Date.now() + days * 86_400_000))
const made: string[] = []

async function cleanUp() {
  for (const id of made) await api(`/rest/v1/timetable_draft?id=eq.${id}`, { method: 'DELETE' })
  for (const r of await select<{ id: string }>('route', `name->>ja=like.${like}&operator_id=eq.${OPERATOR_ID}&select=id`)) {
    for (const p of await select<{ id: string }>('trip_pattern', `route_id=eq.${r.id}&select=id`)) await api(`/rest/v1/trip?pattern_id=eq.${p.id}`, { method: 'DELETE' })
    await api(`/rest/v1/route?id=eq.${r.id}`, { method: 'DELETE' })
  }
  await api(`/rest/v1/service_calendar?name=like.${like}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
  await api(`/rest/v1/stop?name->>ja=like.${like}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
}
test.beforeAll(cleanUp)
test.afterAll(cleanUp)

const csv = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })

test('a first timetable: read, completed and started', async ({ page }) => {
  const [route, station, hospital, days] = [label('本線'), label('駅前'), label('病院'), label('スクール')]
  await page.goto('/schedule')
  await page.getByTestId('make-timetable').click()
  await page.getByTestId('timetable-file').locator('input[type=file]').setInputFiles([
    csv('main.csv', `路線,${route}\n方向,往路\n運行日,${days}\n停留所,1,2\n${station},8:00,9:00\n${hospital},8:10,運休\n`),
    csv('stops.csv', `停留所,緯度,経度\n${station},34.7,135.2\n`),
  ])
  await expect(page.getByTestId('file-route')).toContainText(`${route} 2便`)
  await page.getByTestId('file-from').locator('input').fill(date(5))
  await page.getByTestId('file-next').click()
  await page.waitForURL(/\/timetable\/[0-9a-f-]{36}$/)
  made.push(page.url().split('/').at(-1)!)

  const place = (code: string) => page.locator(`[data-testid="timetable-place"][data-code="${code}"]`)
  await expect(page.getByTestId('timetable-place')).toHaveCount(3)
  await expect(page.getByTestId('start-timetable')).toBeDisabled()
  await expect(place('time_unreadable')).toContainText(`「${hospital}」の時刻「運休」`)
  await place('time_unreadable').getByTestId('open-trip').click()
  await expect(page.getByTestId('timetable-trip-dialog').getByRole('textbox', { name: `${hospital} 時刻` })).toHaveValue('運休')
  await page.getByLabel(`${hospital} 時刻`).fill('9:10')
  await page.getByTestId('save-trip').click()
  await expect(place('time_unreadable')).toHaveCount(0)

  await place('days_unknown').getByTestId('open-days').click()
  await page.getByRole('dialog').getByRole('button', { name: '土' }).click()
  await page.getByTestId('save-days').click()
  await expect(place('days_unknown')).toHaveCount(0)
  await expect(page.getByTestId('timetable-day-kinds')).toContainText('土 · 祝日運休')

  await place('stop_without_place').getByTestId('open-stop').click()
  await clickMap(page, 'timetable-stop-dialog', 0.6, 0.4)
  await page.getByTestId('stop-choose').click()
  await expect(page.getByTestId('timetable-place')).toHaveCount(0)

  // Left and opened again, as a colleague would.
  await page.goto('/schedule')
  await page.getByTestId('new-timetables').getByRole('link', { name: route }).click()
  await expect(page.getByTestId('route-changes')).toContainText('増える便 2')
  await page.getByTestId('start-timetable').click()
  await page.getByRole('dialog').getByRole('button', { name: 'この日から使う' }).click()
  await expect(page.getByTestId('timetable-applied')).toBeVisible()
  const [r] = await select<{ trip_pattern: { trip: { start_time: number }[] }[] }>('route', `name->>ja=eq.${encodeURIComponent(route)}&select=trip_pattern(trip(start_time))`)
  expect(r!.trip_pattern.flatMap(p => p.trip.map(x => x.start_time)).sort()).toEqual([28800, 32400])
  await page.getByTestId('take-back-timetable').click()
  await page.getByRole('dialog').getByRole('button', { name: '取り消す' }).click()
  await expect(page.getByTestId('timetable-closed')).toBeVisible()
})

test('the current timetable comes back from Excel for its own route', async ({ page }) => {
  await page.goto('/timetable/new')
  const downloading = page.waitForEvent('download')
  await page.getByTestId('download-current').click()
  const file = await (await downloading).path()
  await page.getByTestId('timetable-file').locator('input[type=file]').setInputFiles({ name: 'now.xlsx', mimeType: 'application/octet-stream', buffer: await (await import('node:fs/promises')).readFile(file) })
  await expect(page.getByTestId('file-read')).toBeVisible()
  await expect(page.getByTestId('file-problems')).toHaveCount(0)
  await expect(page.getByTestId('file-route').first()).not.toContainText('新しい路線として作る')
  await page.getByTestId('file-from').locator('input').fill(date(5))
  await page.getByTestId('file-next').click()
  await page.waitForURL(/\/timetable\/[0-9a-f-]{36}$/)
  made.push(page.url().split('/').at(-1)!)
  // Nothing to answer: stops, days and routes are known.
  await expect(page.getByTestId('timetable-day-kinds')).toBeVisible()
  await expect(page.getByTestId('timetable-place')).toHaveCount(0)
})
