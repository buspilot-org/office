import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import TimetableEnds from '~/components/TimetableEnds.vue'
import SchedulePage from '~/pages/schedule.vue'
import TimetablePage from '~/pages/timetable/[id].vue'
import { forgetReferences } from '~/utils/referenceCache'
import { fakeSupabase, type Call } from './fakeSupabase'

vi.mock('~/components/StopMap.vue', () => ({ default: { name: 'StopMap', props: ['point', 'stops'], emits: ['update:point'], template: '<div />', methods: { show() {}, resize() {} } } }))

// office#217: a new timetable before it starts, and one that runs out.

let fake: ReturnType<typeof fakeSupabase>
mockNuxtImport('useSupabaseClient', () => () => fake.client)
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))
if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

const memberships = [{ role: 'owner', operator: { id: 'op1', slug: 'demo', name: { en: 'Demo' }, timezone: 'Asia/Tokyo', languages: ['ja', 'en'], branding: {}, default_visibility: 'invited_eta', updated_at: '' } }]
const route = { id: 'r1', operator_id: 'op1', name: { en: 'Kitano' }, short_name: 'K', color: null, text_color: null, visibility: 'public', active: true, sort_order: 0 }
const calendar = (id: string, name: string, start: string, end: string) => ({ id, name, weekdays: 31, start_date: start, end_date: end, skip_national_holidays: true, run_on_national_holidays: false, calendar_exception: [] })
const pattern = { id: 'p1', name: 'Loop', route_id: 'r1', operator_id: 'op1', direction: null, shape_id: 'sh', archived_at: null, valid_from: null, valid_until: null, route, pattern_stop: [{ stop_id: 'S', stop_sequence: 1 }, { stop_id: 'H', stop_sequence: 2 }] }
const trip = (id: string, cal: string, start: number) => ({ id, pattern_id: 'p1', service_calendar_id: cal, start_time: start, headsign: null, vehicle_id: null })

const content = {
  version: 1,
  stops: [{ key: 's', name: { en: 'Station' } }, { key: 'h', name: { en: 'Hospital' } }],
  routes: [{ key: 'r', name: { en: 'Kitano' }, route_id: 'r1' }],
  days: [{ key: 'wk', name: 'Weekdays', weekdays: 31, holidays: 'skip' }],
  trips: [['7:35', '7:45'], ['9:00', '9:10']].map(([a, b]) => ({ route: 'r', days: 'wk', stops: [['s', a], ['h', b]] })),
}
const ready = {
  checks: [], can_apply: true, fingerprint: 'print-1', takes_back: [],
  routes: [{ key: 'r', route_id: 'r1', new: 2, unchanged: 0, ending: 2 }],
  trips: [{ trip: 0, trip_id: null }, { trip: 1, trip_id: null }],
  ending: [{ trip_id: 't1', route_id: 'r1', pattern_id: 'p1', start_time: 27120, headsign: null }, { trip_id: 't2', route_id: 'r1', pattern_id: 'p1', start_time: 61200, headsign: null }],
  pairs: [{ trip_id: 't1', trip: 0, minutes: 3 }],
  shifts: { by_hand: [], without_replacement: [{ weekly_shift_id: 'w1', trip_id: 't2' }], lost: [] },
  stops: { s: 'S', h: 'H' },
}
let draft: Record<string, unknown> | null
let preview: unknown
let calendars: ReturnType<typeof calendar>[]
let trips: ReturnType<typeof trip>[]
let published: boolean
let saveFinds: boolean
let applied: unknown[]
let rpcErrors: Record<string, unknown>

function rows(table: string, ops: Call[]) {
  const did = (op: string) => ops.some(o => o.op === op)
  if (table === 'timetable_draft') {
    if (did('update')) return saveFinds ? [{ id: 'd1' }] : []
    if (did('maybeSingle')) return draft
    if (ops.some(o => o.op === 'eq' && o.args[1] === 'applied')) return applied
    return draft ? [{ ...draft, routes: content.routes }] : []
  }
  if (table === 'stop') return [{ id: 'H', name: { en: 'Hospital North' }, notes: null, gtfs_id: null }, { id: 'S', name: { en: 'Station' }, notes: null, gtfs_id: null }]
  if (table === 'gtfs_publication') return { enabled: published }
  if (table === 'trip_pattern') return [pattern]
  if (table === 'route') return [route]
  if (table === 'service_calendar') return did('update') && !saveFinds ? [] : calendars
  if (table === 'staff_trip') return trips
  if (table === 'national_holiday') return [{ date: '2027-11-23', name: { en: 'Holiday' } }]
  if (table === 'weekly_shift') return [{ id: 'w1', user_id: 'u1', weekdays: 3, start_time: 25200, end_time: 64800 }]
  return []
}
const callsOf = (name: string) => (vi.mocked(fake.client.rpc).mock.calls as unknown as [string, unknown][]).filter(c => c[0] === name).map(c => c[1])
const updates = (table: string) => fake.calls.filter(c => c.table === table && c.op === 'update').map(c => c.args[0])
const wrappers: { unmount: () => void }[] = []

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-03-10T03:00:00Z'))
  draft = { id: 'd1', status: 'open', name: null, valid_from: '2027-04-01', valid_until: '2027-12-28', content, answers: { kept: 'yes' }, updated_at: 'v1' }
  preview = ready
  calendars = [calendar('c1', 'Old weekdays', '2026-04-01', '2027-12-31')]
  trips = [trip('t1', 'c1', 27120), trip('t2', 'c1', 61200)]
  published = false
  saveFinds = true
  applied = []
  rpcErrors = {}
  fake = fakeSupabase(rows)
  Object.assign(fake.client, { auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) } })
  fake.client.rpc = vi.fn(async (name: string) => {
    if (rpcErrors[name]) return { data: null, error: rpcErrors[name] }
    if (name === 'preview_timetable_draft') return { data: preview, error: null }
    if (name === 'list_staff') return { data: [{ user_id: 'u1', display_name: 'Sato', role: 'driver', email: null, signed_in: true }], error: null }
    if (name === 'apply_timetable_draft') draft = { ...draft, status: 'applied' }
    if (name === 'take_back_timetable_draft') draft = { ...draft, status: 'taken_back' }
    return { data: [], error: null }
  }) as unknown as typeof fake.client.rpc
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = memberships
  useState<string | null>('operator-loaded-for').value = 'me'
  useState<unknown[]>('notices').value = []
  forgetReferences('op1')
})
afterEach(() => {
  wrappers.splice(0).forEach(w => w.unmount())
  document.body.innerHTML = ''
  vi.useRealTimers()
})

async function open(page: typeof TimetablePage | typeof SchedulePage | typeof TimetableEnds, address = '/') {
  const w = await mountSuspended(page as typeof SchedulePage, { route: address })
  wrappers.push(w)
  await flushPromises()
  return w
}
const press = async (label: string) => {
  [...document.body.querySelectorAll<HTMLElement>('.v-dialog button')].filter(b => b.textContent?.trim() === label).at(-1)!.click()
  await flushPromises()
}
const notices = () => useState<{ text: string }[]>('notices').value.map(n => n.text).join()
const dialogText = () => [...document.body.querySelectorAll('.v-dialog')].map(d => d.textContent).join()
type Page = Awaited<ReturnType<typeof open>>
const placeTexts = (w: Page) => w.findAll('[data-testid="timetable-place"]').map(p => p.text())
const click = async (w: Page, id: string) => {
  await w.find(`[data-testid="${id}"]`).trigger('click')
  await flushPromises()
}

describe('the page of a new timetable', () => {
  it('says what changes, and which shift loses a trip', async () => {
    const w = await open(TimetablePage, '/timetable/d1')
    const panel = w.find('[data-testid="route-changes"]')
    expect(panel.text()).toContain('Changed trips: 1')
    expect(panel.text()).toContain('Ending trips: 1')
    expect(panel.text()).toContain('New trips: 1')
    await panel.find('button').trigger('click')
    await flushPromises()
    const pairs = w.find('[data-testid="pairs"]').findAll('tbody tr').map(r => r.text())
    expect(pairs[0]).toContain('07:32 · Old weekdays')
    expect(pairs[0]).toContain('07:35 · Hospital · Weekdays 3 min later')
    expect(pairs[1]).toMatch(/17:00 · Old weekdays\s*Ends/)
    expect(w.find('[data-testid="added-trips"]').text()).toContain('09:00')
    expect(w.find('[data-testid="shifts-losing"]').text()).toContain('Mon Tue · 07:00–18:00 · Sato: the 17:00 Kitano trip')
  })

  it('another trip takes over: saved with the other answers, then worked out again', async () => {
    const w = await open(TimetablePage, '/timetable/d1')
    await w.find('[data-testid="route-changes"] button').trigger('click')
    await flushPromises()
    await w.findAll('[data-testid="change-pair"]')[1]!.trigger('click')
    await flushPromises()
    w.findComponent({ name: 'VAutocomplete' }).vm.$emit('update:modelValue', 1)
    await flushPromises()
    await press('Save')
    expect(updates('timetable_draft')).toEqual([{ answers: { 'kept': 'yes', 'pair:t2': 1 } }])
    expect(fake.calls.some(c => c.op === 'eq' && c.args[0] === 'updated_at' && c.args[1] === 'v1')).toBe(true)
    expect(callsOf('preview_timetable_draft')).toHaveLength(2)
  })

  it('says so when somebody else changed it first', async () => {
    saveFinds = false
    const w = await open(TimetablePage, '/timetable/d1')
    await w.find('[data-testid="timetable-from"] input').setValue('2027-04-05')
    expect(w.find('[data-testid="start-timetable"]').attributes('disabled')).toBeDefined()
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(updates('timetable_draft')).toEqual([{ valid_from: '2027-04-05', valid_until: '2027-12-28' }])
    expect(notices()).toContain('changed while you were looking')
  })

  it('starts exactly what it shows, after saying what happens; then takes it back', async () => {
    published = true
    const w = await open(TimetablePage, '/timetable/d1')
    await click(w, 'start-timetable')
    expect(dialogText()).toContain('From 1 Apr to 28 Dec, buses run by this timetable. Until the day before, nothing changes.')
    expect(dialogText()).toContain('published timetable data')
    expect(dialogText()).toContain('You can take it back until 30 Mar.')
    expect(dialogText()).not.toContain('not shown on the map')
    await press('Use from this day')
    expect(callsOf('apply_timetable_draft')).toEqual([{ p_id: 'd1', p_fingerprint: 'print-1' }])
    expect(w.find('[data-testid="timetable-applied"]').text()).toContain('until 30 Mar')

    await click(w, 'take-back-timetable')
    await press('Take back')
    expect(callsOf('take_back_timetable_draft')).toEqual([{ p_id: 'd1' }])
    expect(w.find('[data-testid="timetable-closed"]').text()).toContain('taken back')
  })

  it('shows the new preview when something changed since', async () => {
    rpcErrors = { apply_timetable_draft: { code: '40001', hint: 'timetable:preview_again', message: 'x' } }
    const w = await open(TimetablePage, '/timetable/d1')
    await click(w, 'start-timetable')
    preview = { ...ready, fingerprint: 'print-2', pairs: [] }
    await press('Use from this day')
    expect(notices()).toContain('Please check it again')
    expect(w.find('[data-testid="route-changes"]').text()).toContain('Ending trips: 2')
    expect(w.find('[data-testid="timetable-applied"]').exists()).toBe(false)
    rpcErrors = {}
    await click(w, 'start-timetable')
    await press('Use from this day')
    expect(callsOf('apply_timetable_draft').at(-1)).toEqual({ p_id: 'd1', p_fingerprint: 'print-2' })
  })

  it('a first timetable from tomorrow: it can\'t be taken back, and the bus isn\'t on the map yet', async () => {
    draft = { ...draft, valid_from: '2027-03-11', content: { ...content, routes: [{ key: 'r', name: { en: 'Kitano' } }] } }
    preview = { ...ready, routes: [{ key: 'r', route_id: null, new: 2, unchanged: 0, ending: 0 }], ending: [], pairs: [], shifts: { by_hand: [], without_replacement: [], lost: [] }, stops: {} }
    const w = await open(TimetablePage, '/timetable/d1')
    await click(w, 'start-timetable')
    expect(document.body.querySelector('[data-testid="cant-take-back"]')).not.toBeNull()
    expect(dialogText()).toContain('the bus is not shown on the map yet. One drive along the route changes that: Kitano')
    expect(dialogText()).not.toContain('Until the day before')
    await press('Use from this day')
    expect(w.find('[data-testid="take-back-timetable"]').exists()).toBe(false)
  })

  it('what must be fixed is said in plain words, and it can\'t start', async () => {
    preview = { can_apply: false, checks: [
      { level: 'must_fix', code: 'date_too_early', id: 'date_too_early', earliest: '2027-04-03' },
      { level: 'must_fix', code: 'time_backwards', id: 'time_backwards:1', trip: 1, stop_index: 1 },
      { level: 'question', code: 'days_unknown', id: 'q', days: 'wk', answered: false },
      { level: 'hint', code: 'too_fast', id: 'f', trip: 0, stop: 'h', trips: 2 },
    ] }
    const w = await open(TimetablePage, '/timetable/d1')
    expect(w.find('[data-testid="timetable-points"]').text()).toContain('The first day must be 3 Apr or later.')
    expect(w.find('[data-testid="timetable-places"]').text()).toContain('To check (2 places)')
    expect(placeTexts(w)[0]).toContain('9:00 · Kitano · Weekdays: the time at "Hospital" (9:10) is earlier than the one before it.')
    expect(placeTexts(w)[1]).toContain('On which days do the trips of "Weekdays" run?')
    expect(w.find('[data-testid="timetable-hints"]').text()).toContain('Good to know (1)')
    expect(w.find('[data-testid="start-timetable"]').attributes('disabled')).toBeDefined()
    expect(w.find('[data-testid="route-changes"]').exists()).toBe(false)
  })

  const similar = { level: 'question', code: 'stop_similar', id: 'stop_similar:h', stop: 'h', stop_ids: ['H'], answered: false }
  const noPlace = { level: 'must_fix', code: 'stop_without_place', id: 'stop_without_place:h', stop: 'h' }
  const contents = () => updates('timetable_draft').map(u => u as { content: typeof content, answers?: object })
  it('a similar stop: the same one with one click, once for all that is open about it', async () => {
    preview = { can_apply: false, checks: [noPlace, similar] }
    const w = await open(TimetablePage, '/timetable/d1')
    expect(placeTexts(w)).toHaveLength(1)
    expect(placeTexts(w)[0]).toContain('Is "Hospital" the same stop as "Hospital North"?')
    expect(placeTexts(w)[0]).toContain('after "Station"')
    preview = ready
    await click(w, 'same-stop')
    expect(contents()[0]!.content.stops[1]).toEqual({ key: 'h', name: { en: 'Hospital North' }, stop_id: 'H' })
    expect(w.find('[data-testid="timetable-places"]').exists()).toBe(false)
    expect(w.find('[data-testid="start-timetable"]').attributes('disabled')).toBeUndefined()
  })
  it('a new stop is placed on the map', async () => {
    preview = { can_apply: false, checks: [noPlace, similar] }
    const w = await open(TimetablePage, '/timetable/d1')
    await click(w, 'open-stop')
    // Nothing is chosen for the person where an existing one may be meant.
    const save = () => document.body.querySelector<HTMLButtonElement>('[data-testid="stop-choose"]')!
    expect(save().disabled).toBe(true)
    w.findComponent({ name: 'VRadioGroup' }).vm.$emit('update:modelValue', 'new')
    await flushPromises()
    expect(save().disabled).toBe(true)
    w.findComponent({ name: 'StopMap' }).vm.$emit('update:point', [135.7, 35])
    await flushPromises()
    save().click()
    await flushPromises()
    expect(contents()[0]!.content.stops[1]).toEqual({ key: 'h', name: { en: 'Hospital' }, lat: 35, lng: 135.7, new: true })
  })
  it('days, a trip\'s times, a trip that is right, one left out', async () => {
    preview = { can_apply: false, checks: [
      { level: 'question', code: 'days_unknown', id: 'q', days: 'wk', answered: false },
      { level: 'question', code: 'trip_far_from_others', id: 'far:1', trip: 1, answered: false },
    ] }
    const w = await open(TimetablePage, '/timetable/d1')
    await click(w, 'open-days')
    await press('Save')
    expect(contents()[0]!.answers).toEqual({ 'kept': 'yes', 'days_unknown:wk:31:skip': true })
    await click(w, 'it-is-right')
    expect(updates('timetable_draft')[1]).toEqual({ answers: { 'kept': 'yes', 'far:1': true } })
    await click(w, 'open-trip')
    const field = document.body.querySelector<HTMLInputElement>('input[aria-label="Hospital Time"]')!
    field.value = 'x'
    field.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(document.body.querySelector<HTMLButtonElement>('[data-testid="save-trip"]')!.disabled).toBe(true)
    field.value = '9:20'
    field.dispatchEvent(new Event('input'))
    await flushPromises()
    document.body.querySelector<HTMLButtonElement>('[data-testid="save-trip"]')!.click()
    await flushPromises()
    expect(contents()[2]!.content.trips[1]!.stops).toEqual([['s', '9:00'], ['h', '9:20']])
    await click(w, 'leave-out-trip')
    expect(contents()[3]!.content.trips).toHaveLength(1)
  })
  it('the last answer can be taken back', async () => {
    preview = { can_apply: false, checks: [{ level: 'question', code: 'trip_far_from_others', id: 'far:1', trip: 1, answered: false }] }
    const w = await open(TimetablePage, '/timetable/d1')
    expect(w.find('[data-testid="undo-answer"]').exists()).toBe(false)
    await click(w, 'leave-out-trip')
    await click(w, 'undo-answer')
    expect(updates('timetable_draft')[1]).toEqual({ content, answers: { kept: 'yes' } })
    expect(w.find('[data-testid="undo-answer"]').exists()).toBe(false)
  })
  it('a trip with one stop can only be left out; a wait that is far too long is no question', async () => {
    preview = { can_apply: false, checks: [
      { level: 'must_fix', code: 'trip_too_short', id: 'short:0', trip: 0 },
      { level: 'must_fix', code: 'long_wait', id: 'wait:1', trip: 1, stop_index: 1 },
    ] }
    const w = await open(TimetablePage, '/timetable/d1')
    const [short, wait] = w.findAll('[data-testid="timetable-place"]')
    expect(short!.findAll('button').map(b => b.text())).toEqual(['Leave this trip out'])
    expect(wait!.text()).toContain('far too long')
    expect(wait!.find('[data-testid="it-is-right"]').exists()).toBe(false)
    // Buttons with the same words say which place they belong to.
    const said = short!.find('button').attributes('aria-describedby')!
    expect(short!.find(`[id="${said}"]`).text()).toContain('at least two stops')
  })
  it('an answer that somebody else was faster with is not kept, and the dialog closes', async () => {
    preview = { can_apply: false, checks: [similar] }
    saveFinds = false
    const w = await open(TimetablePage, '/timetable/d1')
    await click(w, 'same-stop')
    expect(notices()).toContain('changed while you were looking')
  })

  it('a take back that is refused says why, and the timetable stays', async () => {
    draft = { ...draft, status: 'applied' }
    rpcErrors = { take_back_timetable_draft: { code: '55000', hint: 'timetable:edited', message: 'x' } }
    const w = await open(TimetablePage, '/timetable/d1')
    await click(w, 'take-back-timetable')
    await press('Take back')
    expect(notices()).toContain('were edited since')
    expect(w.find('[data-testid="timetable-applied"]').exists()).toBe(true)
  })

  it('a date being typed stays when a pair is saved; over two years is refused', async () => {
    const w = await open(TimetablePage, '/timetable/d1')
    const until = () => w.find<HTMLInputElement>('[data-testid="timetable-until"] input')
    await until().setValue('2029-04-03')
    expect(w.find('[data-testid="save-dates"]').attributes('disabled')).toBeDefined()
    expect(w.text()).toContain('up to two years')
    await w.find('[data-testid="route-changes"] button').trigger('click')
    await flushPromises()
    await w.find('[data-testid="change-pair"]').trigger('click')
    await flushPromises()
    draft = { ...draft }
    await press('Save')
    expect(until().element.value).toBe('2029-04-03')
  })

  it('one that isn\'t there', async () => {
    draft = null
    const w = await open(TimetablePage, '/timetable/other')
    expect(w.text()).toContain('This timetable was not found')
    expect(callsOf('preview_timetable_draft')).toHaveLength(0)
  })
})

it('the schedule lists it, folds ended trips away and dates the next ones', async () => {
  calendars = [calendar('c0', 'Winter', '2026-04-01', '2027-03-05'), calendar('c1', 'Spring', '2027-03-06', '2027-03-31'), calendar('c2', 'Summer', '2027-04-01', '2027-12-31')]
  trips = [trip('t0', 'c0', 25200), trip('t1', 'c1', 27120), trip('t2', 'c2', 27300)]
  const w = await open(SchedulePage, '/schedule')
  expect(w.find('[data-testid="new-timetables"]').text()).toContain('Kitano')
  const table = () => w.find('[data-testid="trips-table"] tbody').findAll('tr').map(r => r.text())
  expect(table()).toHaveLength(2)
  expect(table()[0]).toContain('until 31 Mar')
  expect(table()[1]).toContain('from 1 Apr')
  await w.find('[data-testid="show-ended-trips"] input').setValue(true)
  expect(table()[0]).toContain('until 5 Mar')
})

describe('Today: a timetable that runs out', () => {
  it('is extended with one button, up to the known holidays', async () => {
    calendars = [calendar('c1', 'Weekdays', '2026-04-01', '2027-03-31')]
    const w = await open(TimetableEnds)
    expect(w.find('[data-testid="timetable-ends"]').text()).toContain('The timetable of Kitano ends on 31 Mar.')
    await click(w, 'extend-timetable')
    await press('Extend')
    expect(updates('service_calendar')).toEqual([{ end_date: '2027-12-31' }])
    expect(fake.calls.some(c => c.op === 'in' && c.args[0] === 'id' && String(c.args[1]) === 'c1')).toBe(true)
  })
  const OLD = () => [calendar('c1', 'Weekdays', '2026-04-01', '2027-03-31')]
  it('is not extended when the next timetable was set while the page was open', async () => {
    calendars = OLD()
    const w = await open(TimetableEnds)
    await click(w, 'extend-timetable')
    calendars = [...OLD(), calendar('c2', 'Next', '2027-04-01', '2027-12-31')]
    trips = [trip('t1', 'c1', 27120), trip('t2', 'c2', 61200)]
    await press('Extend')
    expect(updates('service_calendar')).toEqual([])
    expect(notices()).toContain('it was not extended')
    expect(w.find('[data-testid="timetable-ends"]').exists()).toBe(false)
  })
  it('doesn\'t say "extended" when nothing was saved', async () => {
    calendars = OLD()
    saveFinds = false
    const w = await open(TimetableEnds)
    await click(w, 'extend-timetable')
    await press('Extend')
    expect(updates('service_calendar')).toHaveLength(1)
    expect(notices()).toContain('it was not extended')
    expect(notices()).not.toContain('Extended to')
  })
  it('the dialog closes when the operator changes', async () => {
    calendars = OLD()
    const w = await open(TimetableEnds)
    await click(w, 'extend-timetable')
    useState<string | null>('operator-current').value = 'op2'
    await flushPromises()
    expect(w.findComponent({ name: 'ConfirmDialog' }).props('modelValue')).toBe(false)
  })
  it('says nothing about trips a new timetable has ended', async () => {
    calendars = OLD()
    applied = [{ valid_from: '2027-04-01', changed: [{ calendar_id: 'c1' }] }]
    const w = await open(TimetableEnds)
    expect(w.find('[data-testid="timetable-ends"]').exists()).toBe(false)
  })
  it('says nothing, and reads no timetable, when none ends soon', async () => {
    calendars = []
    const w = await open(TimetableEnds)
    expect(w.find('[data-testid="timetable-ends"]').exists()).toBe(false)
    expect(fake.calls.some(c => c.table === 'staff_trip')).toBe(false)
  })
})
