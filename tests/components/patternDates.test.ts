import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import CalendarDialog from '~/components/CalendarDialog.vue'
import LiveTripDialog from '~/components/LiveTripDialog.vue'
import TripDialog from '~/components/TripDialog.vue'
import RoutePage from '~/pages/routes/[id].vue'
import SchedulePage from '~/pages/schedule.vue'
import { loadStops } from '~/utils/stopList'
import { forgetReferences } from '~/utils/referenceCache'
import { fakeSupabase, type Call } from './fakeSupabase'

// office#234: a route with an old and a new timetable, around the day of the
// change (1 April; the last trips of the old one are on 31 March).

let fake = fakeSupabase()
mockNuxtImport('useSupabaseClient', () => () => fake.client)
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))
if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

const stop = (id: string) => ({ id, name: { en: id } })
const pattern = (id: string, stops: string[], more: object = {}) => ({
  id, name: id, route_id: 'r1', operator_id: 'op1', direction: null, shape_id: 'sh', archived_at: null, valid_from: null, valid_until: null, updated_at: '',
  route: { id: 'r1', name: { en: 'Kitano' }, short_name: 'K', color: null, text_color: null }, shape: null,
  pattern_stop: stops.map((s, i) => ({ pattern_id: id, stop_sequence: i + 1, stop_id: s, stop: stop(s), arrival_offset: i * 60, departure_offset: i * 60 })), ...more,
})
const patterns = [
  pattern('New', ['Station', 'Hospital'], { valid_from: '2027-04-01' }),
  pattern('Old', ['Station', 'Market'], { valid_until: '2027-04-01' }),
]
const route = { id: 'r1', operator_id: 'op1', name: { en: 'Kitano' }, short_name: 'K', color: null, text_color: null, visibility: 'public', active: true, sort_order: 0 }
const calendar = { id: 'c1', name: 'Weekdays', weekdays: 31, start_date: '2026-04-01', end_date: '2027-12-31', skip_national_holidays: true, run_on_national_holidays: false, calendar_exception: [] }
const oldTrip = { id: 't1', pattern_id: 'Old', service_calendar_id: 'c0', start_time: 27000, headsign: null, vehicle_id: null }

const memberships = [{ role: 'owner', operator: { id: 'op1', slug: 'demo', name: { en: 'Demo' }, timezone: 'Asia/Tokyo', languages: ['ja', 'en'], branding: {}, default_visibility: 'invited_eta', updated_at: '' } }]

let oldArchived = false
const c0 = { ...calendar, id: 'c0', name: 'Old weekdays', end_date: '2027-03-31' }

function rows(table: string, ops: Call[]) {
  if (table === 'trip_pattern') {
    const old = (p: { id: string }) => p.id === 'Old' && oldArchived
    if (ops.some(o => o.op === 'update')) {
      oldArchived = false
      return [{ id: 'Old' }]
    }
    return ops.some(o => o.op === 'not') ? patterns.filter(old).map(p => ({ ...p, archived_at: '2027-04-02' })) : patterns.filter(p => !old(p))
  }
  if (table === 'route') return ops.some(o => o.op === 'maybeSingle') ? route : [route]
  if (table === 'service_calendar') return [calendar, c0]
  if (table === 'staff_trip') return [oldTrip]
  if (table === 'stop') return ['Station', 'Hospital', 'Market'].map(id => ({ ...stop(id), notes: null, gtfs_id: null }))
  return []
}
const stubs = { RouteMap: true, RouteLineCard: true, PublicQrCard: true, ReadableLinksCard: true, RouteDialog: true, PatternStopsDialog: true, TripDialog: true, CalendarDialog: true }
const wrappers: { unmount: () => void }[] = []

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  oldArchived = false
  fake = fakeSupabase(rows)
  // The page rules ask who is signed in.
  Object.assign(fake.client, { auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) } })
  fake.client.rpc = vi.fn(async () => ({ data: [], error: null })) as unknown as typeof fake.client.rpc
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = memberships
  useState<string | null>('operator-loaded-for').value = 'me'
  forgetReferences('op1')
})
afterEach(() => {
  wrappers.splice(0).forEach(w => w.unmount())
  document.body.innerHTML = ''
  vi.useRealTimers()
})
/** Just before and just after midnight in Japan. */
const BEFORE = new Date('2027-03-31T14:50:00Z')
const AFTER = new Date('2027-03-31T15:10:00Z')

async function open(page: typeof RoutePage | typeof SchedulePage, address: string) {
  const w = await mountSuspended(page, { route: address, global: { stubs } })
  wrappers.push(w)
  await flushPromises()
  return w
}

describe('a route\'s page', () => {
  const stopsShown = (w: Awaited<ReturnType<typeof open>>) => w.find('[data-testid="pattern-stops"]').text()
  const qrStops = (w: Awaited<ReturnType<typeof open>>) => (w.findComponent({ name: 'PublicQrCard' }).props('stops') as { id: string }[]).map(s => s.id)

  it('before the change: the old one, and the new one with its first day', async () => {
    vi.setSystemTime(BEFORE)
    const w = await open(RoutePage, '/routes/r1')
    expect(w.findAll('.v-tab').map(x => x.text())).toEqual(['Old (until 31 Mar)', 'New (from 1 Apr)'])
    expect(stopsShown(w)).toContain('Market')
    expect(qrStops(w)).toEqual(['Station', 'Market', 'Hospital'])
    expect(w.find('[data-testid="show-archived"]').exists()).toBe(false)
  })

  it('from its first day: the new one; the old one is hidden with those no longer used', async () => {
    vi.setSystemTime(AFTER)
    const w = await open(RoutePage, '/routes/r1')
    expect(stopsShown(w)).toContain('Hospital')
    expect(w.text()).not.toContain('Old')
    expect(qrStops(w)).toEqual(['Station', 'Hospital'])
    await w.find('[data-testid="show-archived"] input').setValue(true)
    await flushPromises()
    expect(w.findAll('.v-tab').map(x => x.text())).toEqual(['New', 'Old (until 31 Mar)'])
  })

  it('a link to an ended one shows it, and says so', async () => {
    vi.setSystemTime(AFTER)
    const w = await open(RoutePage, '/routes/r1?pattern=Old')
    expect(stopsShown(w)).toContain('Market')
    expect(w.find('[data-testid="pattern-over"]').text()).toContain('until 31 Mar')
  })
})

it('an archived pattern that is over stays on screen when it is used again, and says so', async () => {
  vi.setSystemTime(AFTER)
  oldArchived = true
  const w = await open(RoutePage, '/routes/r1')
  await w.find('[data-testid="show-archived"] input').setValue(true)
  await flushPromises()
  await w.findAll('.v-tab').find(x => x.text() === 'Old')!.trigger('click')
  await flushPromises()
  await w.find('[data-testid="pattern-archived"]').findAll('button').at(-1)!.trigger('click')
  await flushPromises()
  expect(w.findAll('.v-tab').map(x => x.text())).toEqual(['New', 'Old (until 31 Mar)'])
  expect(w.find('[data-testid="pattern-over"]').exists()).toBe(true)
})

describe('a calendar of the old timetable', () => {
  const click = async (label: string) => {
    [...document.body.querySelectorAll('button')].find(b => b.textContent?.trim() === label)!.click()
    await flushPromises()
  }
  const QUESTION = 'these patterns are used on more days: Kitano · Old (until 30 Jun)'

  it('asks before it is extended', async () => {
    vi.setSystemTime(AFTER)
    const update = () => fake.calls.filter(c => c.table === 'service_calendar' && c.op === 'update')
    const w = await mountSuspended(CalendarDialog, { props: { modelValue: true, calendar: { ...c0, end_date: '2027-06-30' }, holidays: [], patterns: [patterns[1]] } as never })
    wrappers.push(w)
    await flushPromises()
    await click('Save')
    expect(document.body.textContent).toContain(QUESTION)
    expect(update()).toHaveLength(0)
    await click('Save the calendar')
    expect(update()).toHaveLength(1)
  })

  it('asks before an extra day, not before a day off', async () => {
    vi.setSystemTime(AFTER)
    const w = await open(SchedulePage, '/schedule')
    const vm = w.vm as unknown as { exceptionForm: Record<string, object>, addException: (c: object) => Promise<void> }
    const inserts = () => fake.calls.filter(c => c.table === 'calendar_exception' && c.op === 'insert').length
    vm.exceptionForm.c0 = { start: '2027-06-30', end: '', type: 'removed', reason: '' }
    await vm.addException(c0)
    expect(inserts()).toBe(1)
    vm.exceptionForm.c0 = { start: '2027-06-30', end: '', type: 'added', reason: '' }
    await vm.addException(c0)
    await flushPromises()
    expect(inserts()).toBe(1)
    expect(document.body.textContent).toContain(QUESTION)
    await click('Add the day')
    expect(inserts()).toBe(2)
  })
})

describe('the schedule page', () => {
  const offered = (w: Awaited<ReturnType<typeof open>>) => (w.findComponent({ name: 'VSelect' }).props('items') as { title: string }[]).map(i => i.title)

  it('offers ended patterns only by a link', async () => {
    vi.setSystemTime(BEFORE)
    expect(offered(await open(SchedulePage, '/schedule'))).toEqual(['Kitano · Old (until 31 Mar)', 'Kitano · New (from 1 Apr)'])
    vi.setSystemTime(AFTER)
    expect(offered(await open(SchedulePage, '/schedule'))).toEqual(['Kitano · New'])
    const w = await open(SchedulePage, '/schedule?pattern=Old')
    expect(offered(w)).toEqual(['Kitano · New', 'Kitano · Old (until 31 Mar)'])
    expect(w.find('[data-testid="schedule-pattern-over"]').exists()).toBe(true)
    expect(w.find('[data-testid="trips-table"]').text()).toContain('07:30')
  })
})

describe('a trip on days its pattern is not used on', () => {
  const click = async (find: (b: HTMLButtonElement) => boolean) => {
    [...document.body.querySelectorAll('button')].find(find)!.click()
    await flushPromises()
  }
  const inserts = () => fake.calls.filter(c => c.table === 'trip' && c.op === 'insert')
  const mountDialog = async (end: string) => {
    vi.setSystemTime(AFTER)
    const w = await mountSuspended(TripDialog, { props: { 'modelValue': true, 'mode': 'copy', 'patternId': 'Old', 'pattern': patterns[1] as never, 'trip': { ...oldTrip, service_calendar_id: 'c1' } as never, 'calendars': [{ ...calendar, end_date: end }] as never } })
    wrappers.push(w)
    await flushPromises()
    const input = document.body.querySelector<HTMLInputElement>('[data-testid="trip-start-time"] input')!
    input.value = '08:00'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    await click(b => b.dataset.testid === 'trip-save')
    return w
  }

  it('asks first, with the new last day', async () => {
    const w = await mountDialog('2027-12-31')
    expect(inserts()).toHaveLength(0)
    expect(document.body.textContent).toContain('The last day of the pattern "Old" is 31 Mar. With this trip, it becomes 31 Dec.')
    await click(b => !!b.textContent?.includes('Save the trip'))
    expect(inserts()).toHaveLength(1)
    expect(w.emitted('saved')).toHaveLength(1)
  })

  it('saves at once when the days stay', async () => {
    await mountDialog('2027-03-31')
    expect(inserts()).toHaveLength(1)
  })
})

it('an extra trip offers the patterns of its day', async () => {
  vi.setSystemTime(BEFORE)
  const w = await mountSuspended(LiveTripDialog, { props: { modelValue: true, trip: null, vehicles: [], routes: [route], patterns, stops: [], audiences: [], ownVehicleIds: null } as never })
  wrappers.push(w)
  await flushPromises()
  const vm = w.vm as unknown as { serviceDate: string, patternId: string | null, patternItems: { value: string }[], patternNotThen: boolean }
  expect(vm.patternItems.map(i => i.value)).toEqual(['Old'])
  vm.patternId = 'Old'
  vm.serviceDate = '2027-04-05'
  await flushPromises()
  expect(vm.patternNotThen).toBe(true)
  vm.patternId = 'New'
  await flushPromises()
  expect(vm.patternItems.map(i => i.value)).toEqual(['New'])
  expect(vm.patternNotThen).toBe(false)
})

it('a stop only the old timetable has is served by no route from the day of the change', async () => {
  const served = async (today: string) => Object.fromEntries((await loadStops(fake.client as never, 'op1', { today })).stops.map(s => [s.id, s.routes.length]))
  expect(await served('2027-03-31')).toEqual({ Station: 1, Hospital: 1, Market: 1 })
  expect(await served('2027-04-01')).toEqual({ Station: 1, Hospital: 1, Market: 0 })
})
