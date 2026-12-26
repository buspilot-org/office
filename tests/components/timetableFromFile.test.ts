import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import NewTimetablePage from '~/pages/timetable/new.vue'
import { forgetReferences } from '~/utils/referenceCache'
import { readSpreadsheet } from '~/utils/spreadsheet'
import { fakeSupabase, type Call } from './fakeSupabase'

// office#216: a new timetable from a file.

let fake: ReturnType<typeof fakeSupabase>
const { went, saved } = vi.hoisted(() => ({ went: vi.fn(), saved: [] as [string, Blob][] }))
mockNuxtImport('useSupabaseClient', () => () => fake.client)
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))
mockNuxtImport('navigateTo', () => went)
mockNuxtImport('downloadBlob', () => (name: string, blob: Blob) => saved.push([name, blob]))

const operator = (id: string) => ({ role: 'owner', operator: { id, slug: id, name: { en: 'Demo Bus' }, timezone: 'Asia/Tokyo', languages: ['ja', 'en'], branding: {}, default_visibility: 'invited_eta', updated_at: '' } })
const route = { id: 'r1', operator_id: 'op1', name: { en: 'Kitano' }, short_name: 'K', color: null, text_color: null, visibility: 'public', active: true, sort_order: 0 }
let routes: unknown[]
let insertError: { message: string } | null
let plan: unknown
let ownStopId: string
let next: boolean
function rows(table: string, ops: Call[]) {
  if (table === 'timetable_draft' && ops.some(o => o.op === 'insert')) return { id: 'd9' }
  if (table === 'route') return routes
  if (routes.length === 0) return table === 'national_holiday' ? [{ date: '2027-11-23', name: { en: 'x' } }] : []
  if (table === 'trip_pattern') return [{ id: 'p1', name: 'Loop', route_id: 'r1', direction: 0, shape_id: null, archived_at: null, valid_from: null, valid_until: null, route, pattern_stop: [{ stop_id: 'S' }, { stop_id: ownStopId }] }]
  if (table === 'pattern_stop') return [['S', 0], [ownStopId, 600]].map(([s, o], i) => ({ pattern_id: 'p1', stop_id: s, stop_sequence: i + 1, arrival_offset: o, departure_offset: o }))
  const calendar = { id: 'c1', name: 'Weekdays', weekdays: 31, start_date: '2026-04-01', end_date: next ? '2027-03-31' : '2027-12-31', skip_national_holidays: true, run_on_national_holidays: false, calendar_exception: [] }
  if (table === 'service_calendar') return next ? [calendar, { ...calendar, id: 'c2', start_date: '2027-04-01', end_date: '2027-12-31' }] : [calendar]
  if (table === 'staff_trip' && next) return [['t1', 'c1', 27000], ['t2', 'c2', 28800]].map(([id, c, s]) => ({ id, pattern_id: 'p1', service_calendar_id: c, start_time: s, headsign: null, vehicle_id: null }))
  if (table === 'staff_trip') return [{ id: 't1', pattern_id: 'p1', service_calendar_id: 'c1', start_time: 27000, headsign: { ja: '病院', en: 'Hospital' }, vehicle_id: null }]
  if (table === 'stop') return [{ id: 'S', name: { ja: '駅' }, notes: null, gtfs_id: null }, { id: ownStopId, name: { ja: '病院' }, notes: null, gtfs_id: null }]
  if (table === 'national_holiday') return [{ date: '2027-11-23', name: { en: 'x' } }]
  return []
}
const wrappers: { unmount: () => void }[] = []
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-03-10T03:00:00Z'))
  went.mockClear()
  saved.length = 0
  routes = [route]
  insertError = null
  plan = { plan: 'x', limited: false }
  ownStopId = 'H'
  next = false
  fake = fakeSupabase(rows)
  const from = fake.client.from
  fake.client.from = (table: string) => {
    const chain = from(table)
    if (table === 'timetable_draft' && insertError) chain.then = (r: (v: unknown) => unknown) => Promise.resolve({ data: null, error: insertError }).then(r)
    return chain
  }
  Object.assign(fake.client, { auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) } })
  fake.client.rpc = vi.fn(async () => ({ data: plan, error: null })) as unknown as typeof fake.client.rpc
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = [operator('op1'), operator('op2')]
  useState<string | null>('operator-loaded-for').value = 'me'
  useState<unknown[]>('notices').value = []
  forgetReferences('op1')
  forgetReferences('op2')
})
afterEach(() => {
  wrappers.splice(0).forEach(w => w.unmount())
  vi.useRealTimers()
})
async function open() {
  const w = await mountSuspended(NewTimetablePage, { route: '/timetable/new' })
  wrappers.push(w)
  await flushPromises()
  return w
}
type Page = Awaited<ReturnType<typeof open>>
const pick = async (w: Page, ...files: File[]) => {
  w.findComponent({ name: 'VFileInput' }).vm.$emit('update:modelValue', files)
  await vi.waitFor(() => expect(w.find('[data-testid="file-read"], [data-testid="file-trouble"], [data-testid="file-problems"]').exists()).toBe(true))
}
const csv = (text: string, name = 'a.csv') => new File([text], name)
const KITANO = 'Route,Kitano\nRunning days,平日\nStop,1,2\n駅,7:35,9:00\n病院,7:45,9:10\n'
const inserted = () => fake.calls.filter(c => c.table === 'timetable_draft' && c.op === 'insert').map(c => c.args[0] as { content: { routes: unknown[], trips: unknown[] } })
const notices = () => useState<{ text: string }[]>('notices').value.map(n => n.text).join()
const dates = (w: Page) => ['from', 'until'].map(x => w.find<HTMLInputElement>(`[data-testid="file-${x}"] input`))

describe('a new timetable from a file', () => {
  it('replaces the route of the same name: dates from the day after tomorrow, saved, then its own page', async () => {
    const w = await open()
    await pick(w, csv(KITANO))
    expect(w.find('[data-testid="file-route"]').text()).toContain('Kitano 2 trips')
    expect(w.find('[data-testid="no-closed-days"]').exists()).toBe(true)
    const next = () => w.find('[data-testid="file-next"]').attributes('disabled')
    expect(next()).toBeDefined()
    const [from, until] = dates(w)
    await from!.setValue('2027-03-11')
    expect(w.text()).toContain('The first day must be 12 Mar or later.')
    expect(next()).toBeDefined()
    await from!.setValue('2027-04-01')
    // A year on, but no further than the known holidays.
    expect(until!.element.value).toBe('2027-12-31')
    await w.find('[data-testid="file-next"]').trigger('click')
    await flushPromises()
    expect(inserted()).toEqual([expect.objectContaining({ operator_id: 'op1', source: 'template', valid_from: '2027-04-01', valid_until: '2027-12-31', answers: {} })])
    expect(inserted()[0]!.content.routes).toEqual([{ key: 'r1', name: { en: 'Kitano' }, route_id: 'r1' }])
    expect(inserted()[0]!.content.trips).toHaveLength(2)
    expect(went).toHaveBeenCalledWith('/timetable/d9')
  })
  it('a last day that somebody has set stays', async () => {
    const w = await open()
    await pick(w, csv(KITANO))
    const [from, until] = dates(w)
    await from!.setValue('2027-04-01')
    await until!.setValue('2027-09-30')
    await from!.setValue('2027-04-05')
    expect(until!.element.value).toBe('2027-09-30')
  })
  it('two routes of the file can\'t replace the same one', async () => {
    const w = await open()
    await pick(w, csv(KITANO), csv(KITANO.replace('Kitano', 'Harbour'), 'b.csv'))
    await dates(w)[0]!.setValue('2027-04-01')
    expect(w.find('[data-testid="route-twice"]').exists()).toBe(false)
    w.findAllComponents({ name: 'VSelect' }).at(-1)!.vm.$emit('update:modelValue', 'r1')
    await flushPromises()
    expect(w.find('[data-testid="route-twice"]').exists()).toBe(true)
    expect(w.find('[data-testid="file-next"]').attributes('disabled')).toBeDefined()
  })
  it('where two routes are called the same, somebody has to choose', async () => {
    routes = [route, { ...route, id: 'r2', short_name: 'N' }]
    const w = await open()
    await pick(w, csv(KITANO))
    await dates(w)[0]!.setValue('2027-04-01')
    expect(w.find('[data-testid="file-route"]').text()).toContain('More than one route has this name.')
    expect(w.find('[data-testid="file-next"]').attributes('disabled')).toBeDefined()
    w.find('[data-testid="file-route"]').findComponent({ name: 'VSelect' }).vm.$emit('update:modelValue', null)
    await flushPromises()
    await w.find('[data-testid="file-next"]').trigger('click')
    await flushPromises()
    expect(inserted()[0]).toMatchObject({ answers: { 'route_same_name:r1': true } })
  })
  it('a new name beside the ID of an existing stop is said', async () => {
    ownStopId = 'a0000000-0000-4000-8000-000000000001'
    const w = await open()
    await pick(w, csv(KITANO.replace('病院', '新病院')), csv(`Stop,ID\n新病院,${ownStopId}\n`, 'stops.csv'))
    expect(w.find('[data-testid="file-problems"]').text()).toContain('The ID of "新病院" belongs to the stop "病院".')
  })
  it('says what to correct in the file, and what can\'t be read', async () => {
    const w = await open()
    await pick(w, csv(KITANO.replace('Route,Kitano\n', '')), csv('a,b', 'notes.csv'))
    expect(w.find('[data-testid="file-problems"]').text()).toContain('Sheet "a.csv": The name of the route is missing.')
    expect(w.find('[data-testid="file-unread"]').text()).toContain('notes.csv')
    expect(w.find('[data-testid="file-read"]').exists()).toBe(false)
    w.findComponent({ name: 'VFileInput' }).vm.$emit('update:modelValue', [csv('%PDF', 'a.pdf')])
    await vi.waitFor(() => expect(w.find('[data-testid="file-trouble"]').text()).toContain('"a.pdf" could not be read'))
    expect(w.find('[data-testid="file-problems"]').exists()).toBe(false)
  })
  it('too many being prepared is said in plain words', async () => {
    insertError = Object.assign({ message: 'at most 20' }, { code: '54000', hint: 'limit:open_timetable_drafts:20' })
    const w = await open()
    await pick(w, csv(KITANO))
    await dates(w)[0]!.setValue('2027-04-01')
    await w.find('[data-testid="file-next"]').trigger('click')
    await flushPromises()
    expect(notices()).toContain('20 timetables are being prepared already')
    expect(went).not.toHaveBeenCalled()
  })
  it('another operator starts empty', async () => {
    const w = await open()
    await pick(w, csv(KITANO))
    useState<string | null>('operator-current').value = 'op2'
    await flushPromises()
    expect(w.find('[data-testid="file-read"]').exists()).toBe(false)
  })
  it('a plan without timetables is told first, and the file can still be read', async () => {
    plan = { plan: 'free', limited: true, entitlements: { scheduled_routes: false }, vehicles_counted_today: 0, days_used_this_month: 0, today: '2027-03-10' }
    const w = await open()
    expect(w.find('[data-testid="plan-notice"]').text()).toContain('Your plan does not include timetables.')
    await pick(w, csv(KITANO))
    expect(w.find('[data-testid="file-read"]').exists()).toBe(true)
  })
})

describe('the template', () => {
  it('holds the current timetable', async () => {
    const w = await open()
    await w.find('[data-testid="download-current"]').trigger('click')
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]![0]).toBe('timetable-Demo-Bus-2027-03-10.xlsx')
    const sheets = await readSpreadsheet(new File([saved[0]![1]], 'x.xlsx'))
    expect(sheets.map(s => s.name)).toEqual(['How to use', 'Kitano Outbound Weekdays', 'Stop', 'Running days', 'Closed and extra days'])
    expect(sheets[1]!.rows.slice(-2)).toEqual([['駅', '7:30'], ['病院', '7:40']])
  })
  it('or the next one, where one is set already', async () => {
    next = true
    const w = await open()
    w.findAllComponents({ name: 'VSelect' })[1]!.vm.$emit('update:modelValue', '2027-04-01')
    await flushPromises()
    expect(w.find('[data-testid="download-current"]').text()).toBe('Download the next timetable')
    await w.find('[data-testid="download-current"]').trigger('click')
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    expect((await readSpreadsheet(new File([saved[0]![1]], 'x.xlsx')))[1]!.rows.slice(-2)).toEqual([['駅', '8:00'], ['病院', '8:10']])
  })
  it('is empty with an example for a new operator', async () => {
    routes = []
    const w = await open()
    expect(w.find('[data-testid="download-current"]').exists()).toBe(false)
    await w.find('[data-testid="download-empty"]').trigger('click')
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    expect((await readSpreadsheet(new File([saved[0]![1]], 'x.xlsx'))).map(s => s.name)).toContain('Example')
  })
})
