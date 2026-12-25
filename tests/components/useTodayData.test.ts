// office#115: the Today page reads the schedule and other static data once
// per operator and day, live trips on later days every 10 minutes, and polls
// only today's trip instances and vehicle positions, in a visible tab.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { forgetReferences } from '../../app/utils/referenceCache'
import { fakeSupabase } from './fakeSupabase'

import type { Call } from './fakeSupabase'

let instanceRows: unknown[] = []
let upcomingRows: unknown[] = []
let openShifts: unknown[] = []
let tomorrowRows: unknown[] = []
// Today's instances, live trips on later days (the read with `gt`), or tomorrow's timetable trips (the read with `range`).
const dataFor = (table: string, ops: Call[]) => {
  if (table === 'shift') return openShifts
  if (table !== 'staff_trip_instance') return []
  if (ops.some(o => o.op === 'range')) return tomorrowRows
  return ops.some(o => o.op === 'gt') ? upcomingRows : instanceRows
}
let fake = fakeSupabase(dataFor)
mockNuxtImport('useSupabaseClient', () => () => fake.client)
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))
// The engine's staff stream (server#286): the test says when it is live and what changed.
const streamLive = ref(false)
let streamChange: (parts: ('trips' | 'positions' | 'shifts')[], fresh: boolean) => void = () => {}
mockNuxtImport('useStaffStream', () => (cb: typeof streamChange) => {
  streamChange = cb
  return { live: streamLive }
})

let visibility: DocumentVisibilityState = 'visible'
Object.defineProperty(document, 'visibilityState', { get: () => visibility, configurable: true })

function operatorState() {
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja', 'en'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00' } }]
}

function instance(id: string, patternId: string | null, kind = 'scheduled', serviceDate = '2026-12-10') {
  return {
    id, kind, status: 'planned', service_date: serviceDate, trip_id: null, pattern_id: patternId, route_id: null, vehicle_id: null,
    title: null, visible_until: null, not_before: null, planned_start: null, started_at: null, ended_at: null, off_route_since: null,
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

const POLL = { staff_trip_instance: 2, vehicle_state: 1 }
// Only buses moved: tomorrow's trips are not read again.
const MOVED = { staff_trip_instance: 1, vehicle_state: 1 }
const FIRST = {
  'staff_trip_instance': 3, 'vehicle_state': 1, 'trip_pattern': 1, 'staff_trip': 1, 'service_calendar': 1, 'rpc:service_days': 1,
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
    // Each test reads for itself, not from the cache between pages (office#117).
    forgetReferences()
    // Only the poll's interval and the clock: Nuxt's own timers stay real.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(new Date('2026-12-10T01:00:00Z'))
    useState('national-holidays').value = []
  })
  afterEach(() => {
    vi.useRealTimers()
    visibility = 'visible'
    paused = false
    streamLive.value = false
    instanceRows = []
    upcomingRows = []
    tomorrowRows = []
    fake = fakeSupabase(dataFor)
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

  it('reads the open shifts only for a running bus without a recent position (office#189)', async () => {
    instanceRows = [{ ...instance('t1', 'p1'), status: 'active', vehicle_id: 'v1' }] as never
    openShifts = [{ vehicle_id: 'v1', tracking_device_id: 'a' }, { vehicle_id: 'v1', tracking_device_id: 'b' }]
    const data = await mountToday()
    expect([...data.shared.value]).toEqual(['v1'])
    expect(reads().shift).toBe(1)
    // One shift left: the usual warning again.
    openShifts = openShifts.slice(1)
    await after(30_000)
    expect(data.shared.value.size).toBe(0)
    openShifts = []
  })

  it('lists extra runs among the scheduled trips by their planned start (office#179)', async () => {
    instanceRows = [
      { ...instance('late', 'p1', 'live'), planned_start: '2026-12-10T08:00:00Z' },
      { ...instance('morning', 'p1'), trip: { start_time: 7.5 * 3600 } },
      { ...instance('early', 'p1', 'live'), planned_start: '2026-12-09T22:00:00Z' },
    ] as never
    const data = await mountToday()
    expect(data.instances.value.map(i => i.id)).toEqual(['early', 'morning', 'late'])
  })

  it('with the staff stream live: reads soon after trips change, positions at most every 30 s, polls every 5 minutes (server#286)', async () => {
    await mountToday()
    reads()
    streamLive.value = true
    await flushPromises()
    // Connected right after the first read: no second read.
    streamChange(['trips', 'positions', 'shifts'], true)
    await after(0)
    expect(reads()).toEqual({})
    // Reconnected later: read at once.
    await after(10_000)
    streamChange(['trips', 'positions', 'shifts'], true)
    await after(0)
    expect(reads()).toEqual(POLL)
    // No 30 s poll while the stream is live.
    await after(60_000)
    expect(reads()).toEqual({})
    // Trips changed: read 2 s later, once for a burst.
    streamChange(['trips'], false)
    streamChange(['trips', 'positions'], false)
    await after(2_000)
    expect(reads()).toEqual(POLL)
    // Positions alone: not before 30 s after the last read.
    streamChange(['positions'], false)
    await after(29_000)
    expect(reads()).toEqual({})
    await after(1_000)
    expect(reads()).toEqual(MOVED)
    // Shifts are not on this page.
    streamChange(['shifts'], false)
    await after(10_000)
    expect(reads()).toEqual({})
    // Trips keep changing every 3 s: a read at most every 10 s.
    for (let i = 0; i < 10; i++) {
      streamChange(['trips'], false)
      await after(3_000)
    }
    expect(reads().staff_trip_instance).toBe(6)
    // The safety net: 5 minutes after the timer started.
    await after(4 * 60_000)
    expect(reads().staff_trip_instance).toBeGreaterThanOrEqual(2)
    // Stream down: polling every 30 s again.
    streamLive.value = false
    await flushPromises()
    reads()
    await after(30_000)
    expect(reads()).toEqual(POLL)
  })

  it('reads live trips on later days again every 10 minutes', async () => {
    await mountToday()
    reads()
    await after(9 * 60_000)
    expect(reads().staff_trip_instance).toBe(36)
    // The 20th poll is 10 minutes after the first read: today's instances and later days.
    await after(60_000)
    expect(reads()).toEqual({ staff_trip_instance: 5, vehicle_state: 2 })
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
    // The next poll comes a full 30 s after the read on return.
    await after(29_000)
    expect(reads()).toEqual({})
    await after(1_000)
    expect(reads()).toEqual(POLL)
  })

  it('does not poll offline and reads once when the connection is back (office#11)', async () => {
    const data = await mountToday()
    reads()
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    window.dispatchEvent(new Event('offline'))
    await after(90_000)
    expect(reads()).toEqual({})
    expect(data.error.value).toBe(null)
    onLine.mockRestore()
    window.dispatchEvent(new Event('online'))
    // One second for the connection to settle, then the read.
    await after(1_001)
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
    // A new live trip today also reads the later days again (it may have moved from there).
    expect(reads()).toEqual({ staff_trip_instance: 3, vehicle_state: 1, pattern_stop: 1, trip_instance_stop: 1 })
    expect(calls.find(c => c.table === 'pattern_stop' && c.op === 'in')?.args).toEqual(['pattern_id', ['p2']])
    expect(calls.find(c => c.table === 'trip_instance_stop' && c.op === 'in')?.args).toEqual(['trip_instance_id', ['l1']])

    await after(30_000)
    expect(reads()).toEqual(POLL)
    expect(data.instances.value.map(i => i.id)).toEqual(['i1', 'i2', 'l1'])
  })
  it('lists a live trip moved from tomorrow to today once, and one moved back at once', async () => {
    upcomingRows = [instance('l1', null, 'live', '2026-12-11'), instance('l2', null, 'live', '2026-12-11')]
    const data = await mountToday()
    reads()
    const listed = () => [...data.instances.value, ...data.upcomingLive.value].map(i => `${i.id}@${i.service_date}`)
    expect(listed()).toEqual(['l1@2026-12-11', 'l2@2026-12-11'])

    // Someone moves l1 to today.
    instanceRows = [instance('l1', null, 'live')]
    upcomingRows = [instance('l2', null, 'live', '2026-12-11')]
    await after(30_000)
    expect(listed()).toEqual(['l1@2026-12-10', 'l2@2026-12-11'])
    expect(reads().staff_trip_instance).toBe(3)

    // And back to tomorrow: listed again at once, not after 10 minutes.
    instanceRows = []
    upcomingRows = [instance('l1', null, 'live', '2026-12-11'), instance('l2', null, 'live', '2026-12-11')]
    await after(30_000)
    expect(listed()).toEqual(['l1@2026-12-11', 'l2@2026-12-11'])
  })

  it('drops a cached later trip that shows up today even before the list is read again', async () => {
    upcomingRows = [instance('l1', null, 'live', '2026-12-11')]
    const data = await mountToday()
    // The list of later days fails to read; today's poll already has l1.
    fake.client.from = ((orig: typeof fake.client.from) => (table: string) => {
      const b = orig(table) as Record<string, unknown>
      const gt = b.gt as (...a: unknown[]) => unknown
      b.gt = (...a: unknown[]) => {
        b.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: 'offline' } }).then(resolve)
        return gt(...a)
      }
      return b
    })(fake.client.from) as typeof fake.client.from
    instanceRows = [instance('l1', null, 'live')]
    await after(30_000)
    expect([...data.instances.value, ...data.upcomingLive.value].map(i => i.id)).toEqual(['l1'])
    expect(data.error.value).toBe('offline')
  })

  it('lists tomorrow\'s timetable trips by start, and reads them again when trips change (office#225)', async () => {
    const trip = (id: string, hour: number, status = 'planned') => ({ ...instance(id, 'p1', 'scheduled', '2026-12-11'), status, trip: { start_time: hour * 3600 } })
    tomorrowRows = [trip('night', 24.5), trip('morning', 7.5)]
    const data = await mountToday()
    const listed = () => data.tomorrowTrips.value?.map(i => `${i.id} ${i.status}`)
    expect(listed()).toEqual(['morning planned', 'night planned'])
    expect(fake.calls.filter(c => c.op === 'eq' && c.args[0] === 'service_date').map(c => c.args[1])).toEqual(['2026-12-11'])

    streamLive.value = true
    await flushPromises()
    tomorrowRows = [trip('night', 24.5), trip('morning', 7.5, 'cancelled')]
    streamChange(['trips'], false)
    await after(10_000)
    expect(listed()).toEqual(['morning cancelled', 'night planned'])

    // A failed read keeps them.
    const from = fake.client.from
    fake.client.from = ((table: string) => {
      const b = from(table) as Record<string, unknown>
      const range = b.range as (...a: unknown[]) => unknown
      b.range = (...a: unknown[]) => {
        if (table === 'staff_trip_instance') b.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: 'boom' } }).then(resolve)
        return range(...a)
      }
      return b
    }) as typeof fake.client.from
    await data.refresh()
    expect(data.error.value).toBe('boom')
    expect(listed()).toEqual(['morning cancelled', 'night planned'])
    // On the next day they are not tomorrow's any more.
    vi.setSystemTime(new Date('2026-12-10T15:00:30Z'))
    await data.refresh()
    expect(listed()).toBeUndefined()
  })

  const TOMORROW = { ...instance('m', 'p1', 'scheduled', '2026-12-11'), trip: { start_time: 7.5 * 3600 } }

  it('reads tomorrow again after switching to another operator and straight back (office#225)', async () => {
    tomorrowRows = [TOMORROW]
    const data = await mountToday()
    const memberships = useState<{ role: string, operator: { id: string } }[]>('operator-memberships')
    memberships.value = [...memberships.value, { ...memberships.value[0]!, operator: { ...memberships.value[0]!.operator, id: 'op2' } }]
    const current = useState<string | null>('operator-current')
    // The other operator's trips never arrive.
    let hang = true
    fake.client.from = ((orig: typeof fake.client.from) => (table: string) => {
      const b = orig(table) as Record<string, unknown>
      if (hang && table === 'vehicle_state') b.then = () => new Promise(() => {})
      return b
    })(fake.client.from) as typeof fake.client.from
    current.value = 'op2'
    await flushPromises()
    expect(data.tomorrowTrips.value).toBe(null)
    hang = false
    current.value = 'op1'
    await flushPromises()
    expect(data.tomorrowTrips.value?.map(i => i.id)).toEqual(['m'])
  })

  it('keeps tomorrow due when the reference data fails to read (office#225)', async () => {
    tomorrowRows = [TOMORROW]
    const data = await mountToday()
    streamLive.value = true
    await flushPromises()
    tomorrowRows = [{ ...TOMORROW, status: 'cancelled' }]
    let fail = true
    fake.client.from = ((orig: typeof fake.client.from) => (table: string) => {
      const b = orig(table) as Record<string, unknown>
      if (fail && table === 'stop') b.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: 'boom' } }).then(resolve)
      return b
    })(fake.client.from) as typeof fake.client.from
    await data.reloadAll()
    expect(data.error.value).toBe('boom')
    fail = false
    // Only buses moved.
    streamChange(['positions'], false)
    await after(30_000)
    expect(data.tomorrowTrips.value?.map(i => i.status)).toEqual(['cancelled'])
  })

  it('takes tomorrow with the next read after a reconnect that follows a read of positions only (office#225)', async () => {
    tomorrowRows = [TOMORROW]
    const data = await mountToday()
    streamLive.value = true
    await flushPromises()
    await after(30_000)
    streamChange(['positions'], false)
    await after(2_000)
    expect(reads()).toEqual({ ...FIRST, staff_trip_instance: 4, vehicle_state: 2 })
    tomorrowRows = [{ ...TOMORROW, status: 'cancelled' }]
    streamChange(['trips', 'positions', 'shifts'], true)
    await after(1_000)
    expect(reads()).toEqual({})
    streamChange(['positions'], false)
    await after(30_000)
    expect(data.tomorrowTrips.value?.map(i => i.status)).toEqual(['cancelled'])
  })

  it('polls again when a request hangs', async () => {
    const data = await mountToday()
    reads()
    let hang = true
    fake.client.from = ((orig: typeof fake.client.from) => (table: string) => {
      const b = orig(table) as Record<string, unknown>
      if (hang && table === 'vehicle_state') b.then = () => new Promise(() => {})
      return b
    })(fake.client.from) as typeof fake.client.from
    await after(30_000)
    expect(reads()).toEqual(POLL)
    expect(data.loading.value).toBe(true)

    hang = false
    // Still loading after 30 s: wait; after 60 s it counts as hung.
    await after(30_000)
    expect(reads()).toEqual({})
    await after(30_000)
    expect(reads()).toEqual(POLL)
    expect(data.loading.value).toBe(false)
  })
  it('asks a hung cached read again instead of waiting for the cache (office#117)', async () => {
    let hang = true
    fake.client.from = ((orig: typeof fake.client.from) => (table: string) => {
      const b = orig(table) as Record<string, unknown>
      if (hang && table === 'vehicle') b.then = () => new Promise(() => {})
      return b
    })(fake.client.from) as typeof fake.client.from
    const data = await mountToday()
    expect(data.loading.value).toBe(true)
    reads()

    hang = false
    await after(30_000)
    await after(30_000)
    expect(reads().vehicle).toBe(1)
    expect(data.loading.value).toBe(false)
  })
  it('keeps what was read when another part fails', async () => {
    fake = fakeSupabase(dataFor, { pattern_stop: { message: 'boom' } })
    instanceRows = [instance('i1', 'p1')]
    const data = await mountToday()
    expect(reads()).toEqual({ ...FIRST, pattern_stop: 1 })
    expect(data.error.value).toBe('boom')

    // Only the part that failed is tried again, not the schedule.
    await after(30_000)
    expect(reads()).toEqual({ ...POLL, pattern_stop: 1 })
    expect(data.instances.value.map(i => i.id)).toEqual(['i1'])
  })
})
