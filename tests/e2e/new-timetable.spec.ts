// A new timetable (office#217; needs server migrations
// 20270322100000_timetable_drafts.sql and 20270324110000_timetable_changeover.sql):
// a first timetable of a new route is looked at, started and taken back; one
// for tomorrow is started for good; a timetable that runs out is extended.
// Everything is labelled "e2e …" and deleted afterwards.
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
const said = (d: string) => {
  const [y, m, day] = d.split('-').map(Number)
  return `${d.slice(0, 4) === date(0).slice(0, 4) ? '' : `${y}年`}${m}月${day}日`
}
const daily = label('毎日')

/** As the owner: the database checks names with functions the secret key may not call. */
async function insert<T>(table: string, body: unknown): Promise<T> {
  const res = await asUser(await tokenOf(OWNER_STATE), `/rest/v1/${table}`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(body) })
  expect(res.ok, await res.clone().text()).toBe(true)
  return (await res.json())[0]
}
const prepared: string[] = []
async function prepare(route: string, from: number): Promise<string> {
  const { id } = await insert<{ id: string }>('timetable_draft', {
    operator_id: OPERATOR_ID,
    source: 'template',
    valid_from: date(from),
    valid_until: date(from + 60),
    content: {
      version: 1,
      stops: [{ key: 's', name: { ja: label('駅前') }, lat: 35.0, lng: 135.7, new: true }, { key: 'h', name: { ja: label('病院') }, lat: 35.0, lng: 135.71, new: true }],
      routes: [{ key: 'r', name: { ja: route } }],
      days: [{ key: 'all', name: daily, weekdays: 127, holidays: 'weekday' }],
      trips: [{ route: 'r', days: 'all', stops: [['s', '8:00'], ['h', '8:10', '8:12']] }, { route: 'r', days: 'all', stops: [['s', '9:00'], ['h', '9:10']] }],
    },
  })
  prepared.push(id)
  return id
}

async function cleanUp() {
  for (const id of prepared) await api(`/rest/v1/timetable_draft?id=eq.${id}`, { method: 'DELETE' })
  for (const r of await select<{ id: string }>('route', `name->>ja=like.${like}&operator_id=eq.${OPERATOR_ID}&select=id`)) {
    for (const p of await select<{ id: string }>('trip_pattern', `route_id=eq.${r.id}&select=id`)) await api(`/rest/v1/trip?pattern_id=eq.${p.id}`, { method: 'DELETE' })
    await api(`/rest/v1/route?id=eq.${r.id}`, { method: 'DELETE' })
  }
  await api(`/rest/v1/service_calendar?name=like.${like}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
  await api(`/rest/v1/stop?name->>ja=like.${like}&operator_id=eq.${OPERATOR_ID}`, { method: 'DELETE' })
}
test.beforeAll(cleanUp)
test.afterAll(cleanUp)

async function tripsOf(route: string): Promise<{ id: string }[]> {
  const [r] = await select<{ trip_pattern: { trip: { id: string }[] }[] }>('route', `name->>ja=eq.${encodeURIComponent(route)}&select=trip_pattern(trip(id))`)
  return (r?.trip_pattern ?? []).flatMap(p => p.trip)
}

test('looks at a first timetable, starts it and takes it back', async ({ page }) => {
  const route = label('新しい路線')
  await prepare(route, 7)
  await page.goto('/schedule')
  await page.getByTestId('new-timetables').getByRole('link', { name: route }).click()

  await expect(page.getByTestId('route-changes')).toContainText('増える便 2')
  await page.getByTestId('route-changes').getByRole('button').first().click()
  await expect(page.getByTestId('added-trips')).toContainText(`08:00 · ${label('病院')} · ${daily}`)
  await expect(page.getByTestId('new-timetable-grid')).toContainText('08:10–08:12')

  // Another day: worked out again before it can start.
  await page.getByTestId('timetable-from').locator('input').fill(date(10))
  await expect(page.getByTestId('start-timetable')).toBeDisabled()
  await page.getByTestId('save-dates').click()
  await page.getByTestId('start-timetable').click()
  const ask = page.getByRole('dialog')
  await expect(ask).toContainText(said(date(10)))
  await expect(ask).toContainText('一度走ると表示できます')
  await expect(ask).toContainText(`${said(date(8))}までは取り消せます`)
  await ask.getByRole('button', { name: 'この日から使う' }).click()
  await expect(page.getByTestId('timetable-applied')).toContainText(said(date(10)))
  expect(await tripsOf(route)).toHaveLength(2)

  await page.getByTestId('take-back-timetable').click()
  await page.getByRole('dialog').getByRole('button', { name: '取り消す' }).click()
  await expect(page.getByTestId('timetable-closed')).toBeVisible()
  expect(await tripsOf(route)).toHaveLength(0)
})

test('from tomorrow on: says first that it can\'t be taken back', async ({ page }) => {
  const route = label('明日の路線')
  const id = await prepare(route, 1)
  await page.goto(`/timetable/${id}`)
  await page.getByTestId('start-timetable').click()
  await expect(page.getByTestId('cant-take-back')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'この日から使う' }).click()
  await expect(page.getByTestId('timetable-applied')).toBeVisible()
  await expect(page.getByTestId('take-back-timetable')).toHaveCount(0)
  expect(await tripsOf(route)).toHaveLength(2)
})

test('a timetable that runs out is extended from Today', async ({ page }) => {
  const calendar = `name=eq.${encodeURIComponent(daily)}`
  await api(`/rest/v1/service_calendar?${calendar}`, { method: 'PATCH', body: JSON.stringify({ start_date: date(-60), end_date: date(20) }) })
  await page.goto('/')
  const ends = page.getByTestId('timetable-ends').filter({ hasText: label('明日の路線') })
  await expect(ends).toContainText(said(date(20)))
  await ends.getByTestId('extend-timetable').click()
  await page.getByTestId('extend-until').locator('input').fill(date(90))
  await page.getByRole('dialog').getByRole('button', { name: '延長する' }).click()
  await expect(ends).toHaveCount(0)
  expect(await select('service_calendar', `${calendar}&select=end_date`)).toEqual([{ end_date: date(90) }])
})
