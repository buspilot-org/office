// office#115: the Today page reads the schedule and other static data once
// per operator and day, live trips on later days every 10 minutes, and polls
// only today's trip instances and vehicle positions, in a visible tab.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { fakeSupabase } from './fakeSupabase'

let instanceRows: unknown[] = []
let fake = fakeSupabase(table => (table === 'staff_trip_instance' ? instanceRows : []))
mockNuxtImport('useSupabaseClient', () => () => fake.client)
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))

let visibility: DocumentVisibilityState = 'visible'
Object.defineProperty(document, 'visibilityState', { get: () => visibility, configurable: true })

function operatorState() {
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja', 'en'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00' } }]
}

function instance(id: string, patternId: string | null, kind = 'scheduled') {
  return {
    id, kind, status: 'planned', service_date: '2026-12-10', trip_id: null, pattern_id: patternId, route_id: null, vehicle_id: null,
    title: null, visible_until: null, not_before: null, started_at: null, ended_at: null, off_route_since: null,
    last_confirmed_stop_sequence: null, trip: null, route: null, stop_events: [],
  }
}

/** Requests per table since the last call (an RPC counts under its name). */
function reads() {
  const counts: Record<string, number> = {}
  for (const c of fake.calls) if (c.op === 'select') counts[c.table] = (counts[c.table] ?? 0) + 1
  for (const [name] of fake.client.rpc.mock.calls as unknown as [string][]) counts[`rpc:${name}`] = (counts[`rpc:${name}`] ?? 0) + 1
  fake.calls.length = 0
  fake.client.rpc.mockClear()
  return counts
}

const POLL = { staff_trip_instance: 1, vehicle_state: 1 }
const FIRST = {
  'staff_trip_instance': 2, 'vehicle_state': 1, 'trip_pattern': 1, 'staff_trip': 1, 'service_calendar': 1, 'rpc:service_days': 1,
  'vehicle': 1, 'route': 1, 'stop': 1, 'audience': 1,
}

let paused = false
async function mountToday() {
  operatorState()
  let data!: ReturnType<typeof useTodayData>
  await mountSuspended(defineComponent({
    setup() {
      data = useTodayData({ paused: () => paused })
      return () => h('div')
    },
  }))
  await flushPromises()
  return data
}

async function after(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await flushPromises()
}

describe('useTodayData', () => {
  beforeEach(() => {
    // Only the poll's interval and the clock: Nuxt's own timers stay real.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(new Date('2026-12-10T01:00:00Z'))
    useState('national-holidays').value = []
  })
  afterEach(() => {
    vi.useRealTimers()
    visibility = 'visible'
    paused = false
    instanceRows = []
    fake = fakeSupabase(table => (table === 'staff_trip_instance' ? instanceRows : []))
    useState<string | null>('operator-current').value = null
  })

  it('reads everything once, then polls only instances and positions', async () => {
    const data = await mountToday()
    expect(reads()).toEqual(FIRST)
    expect(data.error.value).toBe(null)
    expect(data.today.value).toBe('2026-12-10')

    await after(30_000)
    expect(reads()).toEqual(POLL)
    await after(30_000)
    expect(reads()).toEqual(POLL)
  })

  it('reads live trips on later days again every 10 minutes', async () => {
    await mountToday()
    reads()
    await after(9 * 60_000)
    expect(reads().staff_trip_instance).toBe(18)
    // The 20th poll is 10 minutes after the first read: today's instances and later days.
    await after(60_000)
    expect(reads()).toEqual({ staff_trip_instance: 3, vehicle_state: 2 })
  })

  it('does not poll a hidden tab and reads once when it comes back', async () => {
    await mountToday()
    reads()
    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    await after(5 * 30_000)
    expect(reads()).toEqual({})

    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(reads()).toEqual(POLL)
  })

  it('holds the poll while a dialog is open', async () => {
    await mountToday()
    reads()
    paused = true
    await after(3 * 30_000)
    expect(reads()).toEqual({})
  })

  it('reads everything again after a save and on the next day', async () => {
    const data = await mountToday()
    reads()
    await data.reloadAll()
    await flushPromises()
    expect(reads()).toEqual(FIRST)

    vi.setSystemTime(new Date('2026-12-10T15:00:30Z')) // 00:00:30 JST on the 11th
    await after(30_000)
    expect(reads()).toEqual(FIRST)
    expect(data.today.value).toBe('2026-12-11')
  })

  it('reads the stops of a pattern or live trip only when it first appears', async () => {
    instanceRows = [instance('i1', 'p1')]
    const data = await mountToday()
    expect(reads()).toMatchObject({ pattern_stop: 1 })

    await after(30_000)
    expect(reads()).toEqual(POLL)

    // The engine creates another instance on a new pattern, and a live trip is added.
    instanceRows = [instance('i1', 'p1'), instance('i2', 'p2'), instance('l1', null, 'live')]
    await after(30_000)
    const calls = [...fake.calls]
    expect(reads()).toEqual({ ...POLL, pattern_stop: 1, trip_instance_stop: 1 })
    expect(calls.find(c => c.table === 'pattern_stop' && c.op === 'in')?.args).toEqual(['pattern_id', ['p2']])
    expect(calls.find(c => c.table === 'trip_instance_stop' && c.op === 'in')?.args).toEqual(['trip_instance_id', ['l1']])

    await after(30_000)
    expect(reads()).toEqual(POLL)
    expect(data.instances.value.map(i => i.id)).toEqual(['i1', 'i2', 'l1'])
  })
})
