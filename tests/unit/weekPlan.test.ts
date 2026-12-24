import { describe, expect, it } from 'vitest'
import { clashDays, openWeekTrips, weekTripsSpan, weekWarnings, type WeekContext, type WeeklyShift, type WeekTrip } from '../../app/utils/weekPlan'

const h = (n: number) => n * 3600
const MON_FRI = 0b11111
const shift = (over: Partial<WeeklyShift>): WeeklyShift => ({
  id: 'a', weekdays: MON_FRI, user_id: 'u1', vehicle_id: 'v1', start_time: h(7), end_time: h(12), start_date: null, end_date: null,
  with_trips: false, skip_national_holidays: true, note: null, updated_at: '', tripIds: [], ...over,
})
const trip = (over: Partial<WeekTrip>): WeekTrip => ({ id: 't1', label: '07:30 A', vehicle_id: null, start: h(7.5), end: h(8), weekdays: MON_FRI, ...over })
const ctx = (over: Partial<WeekContext> = {}, trips: WeekTrip[] = [trip({})]): WeekContext => ({
  shifts: [], trips: new Map(trips.map(t => [t.id, t])), mayDrive: () => true, inactiveVehicles: new Set(), ...over,
})
const kinds = (s: WeeklyShift, c: WeekContext) => weekWarnings(s, c).map(w => w.kind)

describe('clashDays', () => {
  it('only on common weekdays, times and dates', () => {
    expect(clashDays(shift({}), shift({ weekdays: 0b10001, start_time: h(11), end_time: h(13) }))).toBe(0b10001)
    expect(clashDays(shift({}), shift({ start_time: h(12), end_time: h(13) }))).toBe(0)
    expect(clashDays(shift({}), shift({ weekdays: 0b1100000 }))).toBe(0)
    expect(clashDays(shift({ end_date: '2027-03-31' }), shift({ start_date: '2027-04-01' }))).toBe(0)
    expect(clashDays(shift({ end_date: '2027-04-01' }), shift({ start_date: '2027-04-01' }))).toBe(MON_FRI)
  })
  it('past midnight, also from Sunday to Monday', () => {
    const night = shift({ weekdays: 0b1000000, start_time: h(22), end_time: h(32) })
    const monday = shift({ weekdays: 0b1 })
    expect(clashDays(night, monday)).toBe(0b1000000)
    expect(clashDays(monday, night)).toBe(0b1)
    expect(clashDays(shift({ weekdays: 0b10, start_time: h(24.5), end_time: h(28) }), shift({ weekdays: 0b100, start_time: h(3), end_time: h(5) }))).toBe(0b10)
  })
})

describe('weekWarnings', () => {
  it('names a person or vehicle in two places, never the shift itself', () => {
    const other = shift({ id: 'b' })
    expect(kinds(shift({}), ctx({ shifts: [shift({}), other] }))).toEqual(['person', 'vehicle'])
    expect(kinds(shift({ user_id: null, vehicle_id: null }), ctx({ shifts: [shift({ id: 'b', user_id: null, vehicle_id: null })] }))).toEqual([])
  })
  it('says who may not drive and which vehicle is out of use', () => {
    expect(kinds(shift({}), ctx({ mayDrive: () => false }))).toEqual(['mayNotDrive'])
    expect(kinds(shift({}), ctx({ mayDrive: () => null }))).toEqual([])
    expect(kinds(shift({}), ctx({ mayDrive: () => false, inactiveVehicles: new Set(['v1']) }))).toEqual(['vehicleInactive'])
  })
  it('checks the trips', () => {
    const s = shift({ tripIds: ['t1'], with_trips: true })
    expect(kinds(s, ctx())).toEqual([])
    expect(kinds(s, ctx({}, [trip({ weekdays: 0b100000 })]))).toEqual(['tripNotRunning'])
    expect(kinds(s, ctx({}, [trip({ start: h(6) })]))).toEqual(['tripOutside'])
    expect(kinds(s, ctx({}, [trip({ vehicle_id: 'v2' })]))).toEqual(['tripOtherVehicle'])
    expect(kinds(s, ctx({ shifts: [shift({ id: 'b', user_id: 'u2', vehicle_id: 'v2', tripIds: ['t1'] })] }))).toEqual(['tripTaken'])
    expect(kinds(shift({ tripIds: ['t1', 't2'] }), ctx({}, [trip({}), trip({ id: 't2', start: h(7.75), end: h(9) })]))).toEqual(['tripsOverlap'])
    expect(kinds(shift({ tripIds: ['t1', 't2'] }), ctx({}, [trip({ weekdays: 0b1 }), trip({ id: 't2', weekdays: 0b10 })]))).toEqual([])
  })
  it('says when all its trips are gone from the timetable', () => {
    expect(kinds(shift({ with_trips: true, tripIds: [] }), ctx())).toEqual(['tripsGone'])
  })
})

it('weekTripsSpan gives whole minutes that hold every trip', () => {
  expect(weekTripsSpan([trip({ start: 26430, end: 29118 }), trip({ start: 27000, end: 28000 })])).toEqual({ start: 26400, end: 29160 })
  expect(weekTripsSpan([])).toEqual({ start: null, end: null })
})

describe('openWeekTrips', () => {
  it('lists each trip with the weekdays nobody has it', () => {
    const trips = [trip({}), trip({ id: 't0', start: h(6), end: h(7) }), trip({ id: 'gone', weekdays: 0 })]
    const got = (shifts: WeeklyShift[]) => openWeekTrips(trips, shifts, '2026-12-24').map(x => [x.trip.id, x.weekdays])
    expect(got([])).toEqual([['t0', MON_FRI], ['t1', MON_FRI]])
    expect(got([shift({ weekdays: 0b1111, tripIds: ['t1'] }), shift({ tripIds: ['t0'] })])).toEqual([['t1', 0b10000]])
    // One that has ended no longer counts.
    expect(got([shift({ tripIds: ['t0', 't1'], end_date: '2026-12-23' })])).toHaveLength(2)
  })
})
