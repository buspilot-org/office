import { describe, expect, it } from 'vitest'
import { zonedInstant } from "../../app/utils/time"
import { canCancelTrip, cancelNotice, chipStatus, computeWarnings, currentStopSequence, DELAY_THRESHOLD_MINUTES, delayMinutes, groupByVehicle, offDuty } from '../../app/utils/today'
import type { InstanceLike, StopEventLike } from '../../app/utils/today'

const base: InstanceLike = {
  id: 'i1',
  service_date: '2026-11-23',
  status: 'active',
  vehicle_id: 'v1',
  off_route_since: null,
  last_confirmed_stop_sequence: null,
  start_time: 7 * 3600 + 30 * 60,
  stop_events: [],
}
const now = new Date('2026-11-22T22:40:00Z') // 07:40 in Tokyo

describe('computeWarnings', () => {
  it('reports an active trip that is off route', () => {
    const w = computeWarnings([{ ...base, off_route_since: '2026-11-22T22:35:00Z' }], [{ vehicle_id: 'v1', recorded_at: '2026-11-22T22:39:50Z' }], now, 120)
    expect(w).toEqual([{ kind: 'off_route', tripInstanceId: 'i1', vehicleId: 'v1', since: '2026-11-22T22:35:00Z' }])
  })

  it('reports a stale or missing position during an active trip', () => {
    expect(computeWarnings([base], [{ vehicle_id: 'v1', recorded_at: '2026-11-22T22:30:00Z' }], now, 120)[0]).toMatchObject({ kind: 'stale_position', lastSeen: '2026-11-22T22:30:00Z' })
    expect(computeWarnings([base], [], now, 120)[0]).toMatchObject({ kind: 'stale_position', lastSeen: null })
    // Two shifts share the bus: not the phone's fault (office#189).
    expect(computeWarnings([base], [], now, 120, new Set(['v1']))).toEqual([{ kind: 'two_shifts', tripInstanceId: base.id, vehicleId: 'v1' }])
  })

  it('ignores fresh positions and trips that are not running', () => {
    expect(computeWarnings([base], [{ vehicle_id: 'v1', recorded_at: '2026-11-22T22:39:00Z' }], now, 120)).toEqual([])
    expect(computeWarnings([{ ...base, status: 'planned', off_route_since: 'x' }], [], now, 120)).toEqual([])
    expect(computeWarnings([{ ...base, vehicle_id: null }], [], now, 120)).toEqual([])
  })
})

describe('currentStopSequence', () => {
  it('uses the engine’s last confirmed stop', () => {
    expect(currentStopSequence({ last_confirmed_stop_sequence: 3, stop_events: [] })).toBe(3)
  })

  it('falls back to the last reached stop event', () => {
    expect(currentStopSequence({
      last_confirmed_stop_sequence: null,
      stop_events: [
        { stop_sequence: 1, state: 'departed', eta: null },
        { stop_sequence: 2, state: 'passed', eta: null },
        { stop_sequence: 3, state: 'approaching', eta: null },
      ],
    })).toBe(2)
    expect(currentStopSequence({ last_confirmed_stop_sequence: null, stop_events: [] })).toBeNull()
  })
})

describe('delayMinutes', () => {
  const offsets = new Map([[1, 0], [2, 300], [3, 540]])

  it('compares the next ETA with the planned arrival', () => {
    // Stop 2 planned 07:35 Tokyo = 22:35 UTC; ETA 22:38 → 3 min late.
    const inst = { ...base, stop_events: [
      { stop_sequence: 1, state: 'departed' as const, eta: null },
      { stop_sequence: 3, state: 'upcoming' as const, eta: '2026-11-22T22:41:00Z' },
      { stop_sequence: 2, state: 'approaching' as const, eta: '2026-11-22T22:38:00Z' },
    ] }
    expect(delayMinutes(inst, offsets, 'Asia/Tokyo')).toBe(3)
  })

  it('returns early arrivals as negative and null without data', () => {
    const early = { ...base, stop_events: [{ stop_sequence: 2, state: 'upcoming' as const, eta: '2026-11-22T22:33:00Z' }] }
    expect(delayMinutes(early, offsets, 'Asia/Tokyo')).toBe(-2)
    expect(delayMinutes({ ...base, stop_events: [] }, offsets, 'Asia/Tokyo')).toBeNull()
    expect(delayMinutes({ ...early, start_time: null }, offsets, 'Asia/Tokyo')).toBeNull()
    // An extra run counts from its planned start (office#179).
    expect(delayMinutes({ ...early, start_time: null, planned_start: zonedInstant(early.service_date, early.start_time!, 'Asia/Tokyo').toISOString() }, offsets, 'Asia/Tokyo')).toBe(-2)
    expect(delayMinutes(early, new Map(), 'Asia/Tokyo')).toBeNull()
  })
})

describe('groupByVehicle', () => {
  it('groups by vehicle and lists unassigned trips last', () => {
    const groups = groupByVehicle([{ vehicle_id: null, n: 1 }, { vehicle_id: 'a', n: 2 }, { vehicle_id: 'a', n: 3 }])
    expect([...groups.keys()]).toEqual(['a', null])
    expect(groups.get('a')!.map(x => x.n)).toEqual([2, 3])
  })
})

describe('chipStatus (brand status chips)', () => {
  const active = (states: StopEventLike['state'][]) => ({
    status: 'active' as const,
    stop_events: states.map((state, i) => ({ stop_sequence: i + 1, state, eta: null })),
  })

  it('shows the trip status when not running', () => {
    for (const status of ['planned', 'completed', 'cancelled'] as const) {
      expect(chipStatus({ status, stop_events: [] }, 10, true)).toBe(status)
    }
  })

  it('unknown position wins, then arriving, then delayed from 3 minutes, else on time', () => {
    expect(chipStatus(active(['passed', 'approaching']), 10, true)).toBe('unknown')
    expect(chipStatus(active(['passed', 'approaching', 'upcoming']), 10, false)).toBe('arriving')
    expect(chipStatus(active(['passed', 'upcoming', 'approaching']), DELAY_THRESHOLD_MINUTES, false)).toBe('delayed')
    expect(chipStatus(active(['passed', 'upcoming']), DELAY_THRESHOLD_MINUTES - 1, false)).toBe('onTime')
    expect(chipStatus(active(['upcoming']), 0, false)).toBe('onTime')
  })

  it('says only "running" while the delay is not known', () => {
    expect(chipStatus(active(['upcoming']), null, false)).toBe('active')
    // Unknown position and arriving do not need the delay.
    expect(chipStatus(active(['upcoming']), null, true)).toBe('unknown')
    expect(chipStatus(active(['approaching']), null, false)).toBe('arriving')
  })
})

describe('offDuty (office#18)', () => {
  const tz = 'Asia/Tokyo'
  const at1705 = new Date('2026-11-26T08:05:00Z')
  const off = { phase: 'off_duty', last_trip_ended_at: '2026-11-26T08:00:00Z' }
  const trip = (status: InstanceLike['status'], hhmm: string | null, not_before: string | null = null) => {
    const [h, m] = (hhmm ?? '0:0').split(':').map(Number) as [number, number]
    return { status, service_date: '2026-11-26', start_time: hhmm ? h * 3600 + m * 60 : null, not_before }
  }
  it('says off duty, with the end of the trip before when it was today', () => {
    expect(offDuty(off, [trip('completed', '16:00'), trip('planned', '18:00')], at1705, tz)).toEqual({ endedAt: off.last_trip_ended_at })
    expect(offDuty(off, [], new Date('2026-11-26T22:00:00Z'), tz)).toEqual({ endedAt: null })
    expect(offDuty({ ...off, last_trip_ended_at: null }, [], at1705, tz)).toEqual({ endedAt: null })
  })
  it('says nothing while a trip runs, is due or just ended, or for a bus never seen', () => {
    for (const phase of ['on_trip', 'after_trip', 'before_start', 'at_start_stop']) expect(offDuty({ ...off, phase }, [], at1705, tz)).toBeNull()
    expect(offDuty(off, [trip('active', '17:00')], at1705, tz)).toBeNull()
    expect(offDuty(undefined, [], at1705, tz)).toBeNull()
  })
  it('says nothing when a planned trip should have started, starts soon or at an unknown time', () => {
    expect(offDuty(off, [trip('planned', '16:30')], at1705, tz)).toBeNull()
    expect(offDuty(off, [trip('planned', '17:15')], at1705, tz)).toBeNull()
    expect(offDuty(off, [trip('planned', null)], at1705, tz)).toBeNull()
    expect(offDuty(off, [trip('planned', null, '2026-11-26T10:00:00Z')], at1705, tz)).toEqual({ endedAt: off.last_trip_ended_at })
    expect(offDuty(off, [{ ...trip('planned', null), planned_start: '2026-11-26T08:15:00Z' }], at1705, tz)).toBeNull()
  })
})

describe('stops in any order (server#120)', () => {
  const anyOrder = new Set([20, 30])
  const event = (stop_sequence: number, state: 'upcoming' | 'approaching' | 'arrived' | 'departed', arrived_at: string | null = null) => ({ stop_sequence, state, eta: null, arrived_at })

  it('shows the stop the bus came to last, not the highest', () => {
    const inst = { last_confirmed_stop_sequence: 30, stop_events: [event(10, 'departed', '2026-12-24T06:00:00Z'), event(20, 'arrived', '2026-12-24T07:10:00Z'), event(30, 'departed', '2026-12-24T07:00:00Z')] }
    expect(currentStopSequence(inst, anyOrder)).toBe(20)
    expect(currentStopSequence(inst)).toBe(30)
    expect(currentStopSequence({ last_confirmed_stop_sequence: 10, stop_events: [event(10, 'departed', '2026-12-24T06:00:00Z'), event(20, 'upcoming')] }, anyOrder)).toBe(10)
  })

  it('says "arriving" for whichever of them the bus approaches', () => {
    const inst = { status: 'active' as const, stop_events: [event(10, 'departed'), event(20, 'upcoming'), event(30, 'approaching')] }
    expect(chipStatus(inst, null, false, anyOrder)).toBe('arriving')
    expect(chipStatus(inst, null, false)).toBe('active')
    expect(chipStatus({ ...inst, stop_events: [event(10, 'upcoming'), ...inst.stop_events.slice(1)] }, null, false, anyOrder)).toBe('active')
  })
})

describe('cancelling a timetable trip (office#225)', () => {
  const now = new Date('2026-12-25T12:00:00Z')
  const at = (iso: string) => cancelNotice(new Date(iso), now)
  it('says when riders hear of it', () => {
    expect(at('2026-12-25T12:00:00Z')).toBe('past')
    expect(at('2026-12-25T12:01:00Z')).toBe('soon')
    expect(at('2026-12-26T12:00:00Z')).toBe('soon')
    expect(at('2026-12-26T12:01:00Z')).toBe('later')
  })
  it('only a timetable trip that has not started', () => {
    expect(canCancelTrip({ kind: 'scheduled', status: 'planned' })).toBe(true)
    for (const status of ['active', 'completed', 'cancelled']) expect(canCancelTrip({ kind: 'scheduled', status })).toBe(false)
    expect(canCancelTrip({ kind: 'live', status: 'planned' })).toBe(false)
  })
})
