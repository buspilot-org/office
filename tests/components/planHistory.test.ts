// How far back the plan goes (server#365): the trip history page and the
// driven routes in the shift log. The database applies the limit; the pages
// offer only those days and say so.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import HistoryPage from '~/pages/history.vue'
import ShiftsPage from '~/pages/shifts.vue'
import { fakeSupabase } from './fakeSupabase'

let fake = fakeSupabase()
mockNuxtImport('useSupabaseClient', () => () => fake.client)
// The shift log follows the engine's push stream (office#189); not needed here.
mockNuxtImport('useStaffStream', () => () => ({ live: ref(false) }))

const today = dateInTimeZone(new Date(), 'Asia/Tokyo')
const long = (date: string) => new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
let limited = true
let days: number | null | undefined
let planError: { message: string } | null = null
let shiftTrips: unknown[] = []

const shift = {
  id: 's1', vehicle_id: 'v1', vehicle_name: 'Bus 1', started_at: `${daysBefore(today, 10)}T00:00:00Z`, started_by: null, bus_screen: false,
  ended_at: `${today}T00:00:00Z`, ended_how: 'by_hand', ended_by: null, takeover_of: null, tracking_device_id: null, shift_crew: [],
}
const trip = (id: string, date: string) => ({ id, service_date: date, vehicle_id: 'v1', started_at: `${date}T00:00:00Z`, ended_at: `${date}T01:00:00Z`, kind: 'live', title: { en: `Trip ${id}` }, route: null })

beforeEach(() => {
  limited = true
  days = 7
  planError = null
  shiftTrips = []
  fake = fakeSupabase((table: string) => (table === 'shift' ? [shift] : table === 'staff_trip_instance' ? shiftTrips : []))
  fake.client.rpc = vi.fn(async (name: string) => {
    if (name !== 'operator_plan_usage') return { data: [], error: null }
    if (planError) return { data: null, error: planError }
    return { data: { plan: 'small', limited, today, vehicles_counted_today: 1, days_used_this_month: 1, entitlements: { max_vehicles: 3, ...(days === undefined ? {} : { history_days: days }) } }, error: null }
  }) as never
  forgetReferences()
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: 'op1', slug: 'demo', name: { en: 'Demo' }, timezone: 'Asia/Tokyo', languages: ['ja', 'en'], branding: {}, default_visibility: 'invited_eta', updated_at: 'x' } }]
})
afterEach(() => {
  document.body.innerHTML = ''
})

async function open(component: typeof HistoryPage | typeof ShiftsPage) {
  const w = await mountSuspended(component)
  await flushPromises()
  return w
}
type Page = Awaited<ReturnType<typeof open>>
const input = (w: Page, id: string) => w.find(`[data-testid="${id}"] input`)
const value = (w: Page, id: string) => (input(w, id).element as HTMLInputElement).value
const has = (w: Page, id: string) => w.find(`[data-testid="${id}"]`).exists()
const showButton = (w: Page) => w.find('[data-testid="range-apply"]')
const tracksRead = () => fake.calls.filter(c => c.table === 'trip_track' && c.op === 'gte').map(c => c.args[1])

describe('trip history page', () => {
  it('offers the plan\'s days and says from which day', async () => {
    const w = await open(HistoryPage)
    const first = daysBefore(today, 6)
    expect(w.find('[data-testid="history-plan"]').text()).toContain(`from ${long(first)} on`)
    expect(w.find('[data-testid="history-plan"] a').attributes('href')).toContain('/plan')
    expect(input(w, 'range-from').attributes('min')).toBe(first)
    expect(input(w, 'range-to').attributes('min')).toBe(first)
    // The page opens with exactly these days.
    expect([value(w, 'range-from'), value(w, 'range-to')]).toEqual([first, today])
    expect(has(w, 'range-too-early')).toBe(false)
  })

  it('starts at the plan\'s first day when an earlier one is chosen', async () => {
    const w = await open(HistoryPage)
    await input(w, 'range-from').setValue(daysBefore(today, 7))
    expect(w.find('[data-testid="range-too-early"]').text()).toContain(long(daysBefore(today, 6)))
    expect(has(w, 'range-invalid')).toBe(false)
    expect(has(w, 'range-changed')).toBe(false)
    await showButton(w).trigger('click')
    await flushPromises()
    expect(value(w, 'range-from')).toBe(daysBefore(today, 6))
    expect([has(w, 'range-too-early'), has(w, 'range-changed')]).toEqual([false, false])
  })

  it('looks up the plan\'s days when the whole period is before them', async () => {
    const w = await open(HistoryPage)
    await input(w, 'range-from').setValue(daysBefore(today, 40))
    await input(w, 'range-to').setValue(daysBefore(today, 30))
    await showButton(w).trigger('click')
    await flushPromises()
    expect([value(w, 'range-from'), value(w, 'range-to')]).toEqual([daysBefore(today, 6), today])
    expect(tracksRead().at(-1)).toBe(daysBefore(today, 6))
    expect(fake.calls.filter(c => c.table === 'trip_track' && c.op === 'lte').at(-1)!.args[1]).toBe(today)
  })

  it('keeps what it knows when the plan cannot be read later, and learns of a new plan', async () => {
    const w = await open(HistoryPage)
    const show = async () => {
      await showButton(w).trigger('click')
      await flushPromises()
    }
    planError = { message: 'nope' }
    await show()
    expect(has(w, 'history-plan')).toBe(true)
    planError = null
    days = null
    const early = daysBefore(today, 60)
    await input(w, 'range-from').setValue(early)
    expect(has(w, 'range-too-early')).toBe(true)
    await show()
    expect([has(w, 'history-plan'), has(w, 'range-too-early')]).toEqual([false, false])
    expect(value(w, 'range-from')).toBe(early)
  })

  it('never shows one operator\'s limit for another', async () => {
    const w = await open(HistoryPage)
    expect(has(w, 'history-plan')).toBe(true)
    // The other one's plan cannot be read: nothing is known of it.
    planError = { message: 'nope' }
    const memberships = useState<{ role: string, operator: { id: string } }[]>('operator-memberships')
    memberships.value = [...memberships.value, { ...memberships.value[0]!, operator: { ...memberships.value[0]!.operator, id: 'op2' } }]
    useState<string | null>('operator-current').value = 'op2'
    await flushPromises()
    expect(has(w, 'history-plan')).toBe(false)
  })

  it('shortens the first period to a plan with fewer days', async () => {
    days = 3
    const w = await open(HistoryPage)
    expect(value(w, 'range-from')).toBe(daysBefore(today, 2))
    expect(has(w, 'range-changed')).toBe(false)
    expect(has(w, 'range-too-early')).toBe(false)
  })

  it.each([
    ['limits are not enforced', () => { limited = false }],
    ['the plan has no limit', () => { days = null }],
    ['the server does not know the limit yet', () => { days = undefined }],
    ['the plan cannot be read', () => { planError = { message: 'nope' } }],
  ])('any day, and no word about the plan, when %s', async (_, given) => {
    given()
    const w = await open(HistoryPage)
    expect(has(w, 'history-plan')).toBe(false)
    expect(input(w, 'range-from').attributes('min')).toBeUndefined()
    const early = daysBefore(today, 60)
    await input(w, 'range-from').setValue(early)
    expect(has(w, 'range-too-early')).toBe(false)
    await showButton(w).trigger('click')
    await flushPromises()
    expect(tracksRead().at(-1)).toBe(early)
  })
})

describe('trip history page left open', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('goes up to the present day, not the day it was opened', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${daysBefore(today, 10)}T03:00:00Z`) })
    planError = { message: 'nope' }
    const w = await open(HistoryPage)
    expect(value(w, 'range-to')).toBe(daysBefore(today, 10))
    vi.setSystemTime(new Date(`${today}T03:00:00Z`))
    planError = null
    await showButton(w).trigger('click')
    await flushPromises()
    expect([value(w, 'range-from'), value(w, 'range-to')]).toEqual([daysBefore(today, 6), today])
    expect(has(w, 'range-invalid')).toBe(false)
  })
})

describe('driven routes in the shift log', () => {
  beforeEach(() => {
    shiftTrips = [trip('old', daysBefore(today, 7)), trip('new', daysBefore(today, 6))]
  })

  it('offers them from the plan\'s first day on, and says so', async () => {
    const w = await open(ShiftsPage)
    expect(w.find('[data-testid="shift-trips"]').text()).toContain('Trip old')
    expect(w.findAll('[data-testid="driven-route"]').map(x => x.text())).toEqual([expect.stringContaining('Trip new')])
    expect(w.find('[data-testid="routes-plan"]').text()).toContain(`from ${long(daysBefore(today, 6))} on`)
  })

  it('offers all of them, and says nothing, without a limit', async () => {
    days = undefined
    const w = await open(ShiftsPage)
    expect(w.findAll('[data-testid="driven-route"]')).toHaveLength(2)
    expect(has(w, 'routes-plan')).toBe(false)
  })

  it('says nothing when the older trip belongs to no shift shown', async () => {
    shiftTrips = [trip('new', daysBefore(today, 1)), trip('old', daysBefore(today, 12))]
    const w = await open(ShiftsPage)
    expect(has(w, 'routes-plan')).toBe(false)
  })
})
