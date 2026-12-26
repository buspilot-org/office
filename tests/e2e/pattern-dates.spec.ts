// An old and a new timetable of one route (office#234; needs server migration
// 20270323100000_pattern_dates.sql): the route's page shows today's pattern
// first, the next one with its first day and hides the one that is over; the
// schedule offers no ended pattern, and a trip added to one asks first and
// then makes it valid again. Everything is labelled "e2e …" and deleted
// afterwards.
import { expect, test } from '@playwright/test'
import { api, asUser, E2E_LABEL_PREFIX, OPERATOR_ID, select, tokenOf } from './local-supabase'
import { OWNER_STATE } from './global-setup'

test.describe.configure({ mode: 'serial' })
test.use({ storageState: OWNER_STATE })

const run = Date.now()
const label = (s: string) => `${E2E_LABEL_PREFIX}${s} ${run}`
const like = encodeURIComponent(`${E2E_LABEL_PREFIX}*`)
/** The date in Japan, [days] from today. */
const date = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date(Date.now() + days * 86_400_000))
/** How the page writes it, with the year when it is not this one. */
const said = (d: string) => {
  const [y, m, day] = d.split('-').map(Number)
  return `${d.slice(0, 4) === date(0).slice(0, 4) ? '' : `${y}年`}${m}月${day}日`
}
const names = { old: label('前の時刻表'), now: label('いまの時刻表'), next: label('次の時刻表') }
const calendarName = label('毎日')
let routeId = ''
let ids: { old: string, now: string, next: string }

/** As the owner: the database checks names with functions the secret key may not call. */
async function insert<T>(table: string, body: unknown): Promise<T> {
  const res = await asUser(await tokenOf(OWNER_STATE), `/rest/v1/${table}`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(body) })
  expect(res.ok, await res.clone().text()).toBe(true)
  return (await res.json())[0]
}

async function cleanUp() {
  for (const r of await select<{ id: string }>('route', `name->>ja=like.${like}&operator_id=eq.${OPERATOR_ID}&select=id,trip_pattern(id)`)) {
    for (const p of await select<{ id: string }>('trip_pattern', `route_id=eq.${r.id}&select=id`)) await api(`/rest/v1/trip?pattern_id=eq.${p.id}`, { method: 'DELETE' })
    await api(`/rest/v1/route?id=eq.${r.id}`, { method: 'DELETE' })
  }
  await api(`/rest/v1/service_calendar?name=like.${like}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
}

test.beforeAll(async () => {
  await cleanUp()
  const stops = await select<{ id: string }>('stop', `operator_id=eq.${OPERATOR_ID}&select=id&order=id&limit=3`)
  expect(stops.length).toBe(3)
  routeId = (await insert<{ id: string }>('route', { operator_id: OPERATOR_ID, name: { ja: label('北野線') }, short_name: 'K' })).id
  const pattern = async (name: string, more: object, stopIds: string[]) => {
    const { id } = await insert<{ id: string }>('trip_pattern', { operator_id: OPERATOR_ID, route_id: routeId, name, ...more })
    await insert('pattern_stop', stopIds.map((stop_id, i) => ({ operator_id: OPERATOR_ID, pattern_id: id, stop_sequence: i + 1, stop_id, arrival_offset: i * 300, departure_offset: i * 300 })))
    return id
  }
  const [a, b, c] = stops.map(s => s.id) as [string, string, string]
  ids = {
    old: await pattern(names.old, { valid_until: date(0) }, [a, b]),
    now: await pattern(names.now, { valid_from: date(0), valid_until: date(10) }, [a, c]),
    next: await pattern(names.next, { valid_from: date(10) }, [a, b, c]),
  }
  await insert('service_calendar', { operator_id: OPERATOR_ID, name: calendarName, weekdays: 127, start_date: date(-30), end_date: date(30) })
})
test.afterAll(cleanUp)

test('the route shows today\'s pattern first and hides the ended one', async ({ page }) => {
  await page.goto(`/routes/${routeId}`)
  const tabs = page.locator('.v-tab')
  await expect(tabs).toHaveText([`${names.now}（${said(date(9))}まで）`, `${names.next}（${said(date(10))}から）`])
  await expect(page.getByTestId('pattern-stops')).toBeVisible()
  await expect(page.getByTestId('pattern-later')).toHaveCount(0)
  await tabs.nth(1).click()
  await expect(page.getByTestId('pattern-later')).toContainText(said(date(10)))

  await page.getByTestId('show-archived').locator('input').check()
  await expect(tabs).toHaveText([`${names.now}（${said(date(9))}まで）`, `${names.next}（${said(date(10))}から）`, `${names.old}（${said(date(-1))}まで）`])
  await tabs.nth(2).click()
  await expect(page.getByTestId('pattern-over')).toContainText(said(date(-1)))
  await page.getByTestId('pattern-over').getByRole('link').click()
  await expect(page).toHaveURL(new RegExp(`pattern=${ids.old}`))
  await expect(page.getByTestId('schedule-pattern-over')).toBeVisible()
})

test('a trip on the ended pattern asks first, then makes it valid again', async ({ page }) => {
  await page.goto(`/schedule?pattern=${ids.now}`)
  await page.getByTestId('pattern-select').click()
  const options = page.getByRole('option')
  await expect(options.filter({ hasText: names.now })).toBeVisible()
  await expect(options.filter({ hasText: names.next })).toBeVisible()
  await expect(options.filter({ hasText: names.old })).toHaveCount(0)

  await page.goto(`/schedule?pattern=${ids.old}`)
  await page.getByRole('button', { name: '新しい便' }).click()
  await page.getByTestId('trip-start-time').getByRole('textbox').fill('7:30')
  await page.getByRole('dialog').getByRole('combobox').first().click()
  await page.getByRole('option', { name: calendarName }).click()
  await page.getByTestId('trip-save').click()
  const ask = page.getByRole('dialog').filter({ hasText: '期間を広げますか' })
  await expect(ask).toContainText(said(date(-1)))
  await expect(ask).toContainText(said(date(30)))
  expect(await select('trip', `pattern_id=eq.${ids.old}&select=id`)).toHaveLength(0)
  await ask.getByRole('button', { name: '便を保存する' }).click()

  await expect(page.getByTestId('trips-table')).toContainText('07:30')
  // Its new last day is the calendar's: what the dialog said.
  const [row] = await select<{ valid_until: string }>('trip_pattern', `id=eq.${ids.old}&select=valid_until`)
  expect(row!.valid_until).toBe(date(31))
  await expect(page.getByTestId('schedule-pattern-over')).toHaveCount(0)
})
