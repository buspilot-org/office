import { describe, expect, it } from 'vitest'
import { planWarnings, samePlan, swappable, swapWarnings, tripChanges, tripsSpan, tripsWithoutPerson, unplannedTrips } from '../../app/utils/dayPlan'
import type { PlanBooking, PlanContext, PlannedShift, PlanTrip } from '../../app/utils/dayPlan'

const at = (hhmm: string) => `2026-11-26T${hhmm}:00.000Z`
const shift = (id: string, from: string, to: string, over: Partial<PlannedShift> = {}): PlannedShift => ({
  id, service_date: '2026-11-26', user_id: null, vehicle_id: null, starts_at: at(from), ends_at: at(to), note: null, updated_at: '', tripIds: [], weekly_shift_id: null, changed_by_hand: false, laterTripIds: [], ...over,
})
const trip = (id: string, from: string | null, to: string | null, over: Partial<PlanTrip> = {}): PlanTrip => ({
  id, label: id, vehicle_id: null, start: from && at(from), end: to && at(to), cancelled: false, started: false, usualBus: false, ...over,
})
const booking = (over: Partial<PlanBooking>): PlanBooking => ({ id: 'b', vehicle_id: 'v1', kind: 'booking', starts_at: at('09:00'), ends_at: at('10:00'), purpose: 'x', driver_id: null, ...over })
const ctx = (over: Partial<Omit<PlanContext, 'trips'>> & { trips?: PlanTrip[] } = {}): PlanContext => ({
  shifts: [], bookings: [], mayDrive: () => true, inactiveVehicles: new Set(), ...over, trips: new Map((over.trips ?? []).map(t => [t.id, t])),
})
const kinds = (s: PlannedShift, c: PlanContext) => planWarnings(s, c).map(w => w.kind)

describe('planWarnings (office#24)', () => {
  it('finds a person or vehicle planned twice at the same time, not one after the other', () => {
    const me = shift('a', '07:00', '12:00', { user_id: 'u1', vehicle_id: 'v1' })
    expect(kinds(me, ctx({ shifts: [me, shift('b', '11:00', '15:00', { user_id: 'u1', vehicle_id: 'v2' })] }))).toEqual(['person'])
    expect(kinds(me, ctx({ shifts: [me, shift('b', '11:00', '15:00', { user_id: 'u2', vehicle_id: 'v1' })] }))).toEqual(['vehicle'])
    expect(kinds(me, ctx({ shifts: [me, shift('b', '12:00', '15:00', { user_id: 'u1', vehicle_id: 'v1' })] }))).toEqual([])
  })
  it('does not take two open plans for the same person or vehicle', () => {
    expect(kinds(shift('a', '07:00', '12:00'), ctx({ shifts: [shift('b', '07:00', '12:00')] }))).toEqual([])
  })
  it('finds bookings of the vehicle or the person, but not this driver\'s booking of this bus', () => {
    const me = shift('a', '07:00', '12:00', { user_id: 'u1', vehicle_id: 'v1' })
    expect(kinds(me, ctx({ bookings: [booking({ driver_id: 'u2' })] }))).toEqual(['vehicleBooked'])
    expect(kinds(me, ctx({ bookings: [booking({ driver_id: 'u1' })] }))).toEqual([])
    expect(kinds(me, ctx({ bookings: [booking({ kind: 'block' })] }))).toEqual(['vehicleAway'])
    expect(kinds(me, ctx({ bookings: [booking({ driver_id: 'u1', vehicle_id: 'v2' })] }))).toEqual(['personBooked'])
    expect(kinds(shift('a', '10:00', '12:00', { vehicle_id: 'v1' }), ctx({ bookings: [booking({})] }))).toEqual([])
  })
  it('says when the person may not drive the vehicle, not when that is unknown', () => {
    const me = shift('a', '07:00', '12:00', { user_id: 'u1', vehicle_id: 'v1' })
    expect(kinds(me, ctx({ mayDrive: () => false }))).toEqual(['mayNotDrive'])
    expect(kinds(me, ctx({ mayDrive: () => null }))).toEqual([])
  })
  it('says when the vehicle is out of use, even with nobody chosen', () => {
    expect(kinds(shift('a', '07:00', '12:00', { vehicle_id: 'v1' }), ctx({ inactiveVehicles: new Set(['v1']) }))).toEqual(['vehicleInactive'])
  })
  it('checks the trips: hours, vehicle, cancelled, at the same time', () => {
    const check = (trips: PlanTrip[]) => kinds(shift('a', '07:00', '12:00', { vehicle_id: 'v1', tripIds: trips.map(t => t.id) }), ctx({ trips }))
    expect(check([trip('t', '07:00', '12:00', { vehicle_id: 'v1' }), trip('open', null, null)])).toEqual([])
    expect(check([trip('t', '06:50', '08:00')])).toEqual(['tripOutside'])
    expect(check([trip('t', '11:30', '12:10')])).toEqual(['tripOutside'])
    expect(check([trip('t', '12:10', null)])).toEqual(['tripOutside'])
    expect(check([trip('t', '08:00', '09:00', { vehicle_id: 'v2' })])).toEqual(['tripOtherVehicle'])
    expect(check([trip('t', '08:00', '09:00', { vehicle_id: 'v2', cancelled: true })])).toEqual(['tripCancelled'])
    expect(check([trip('t', '08:00', '09:00'), trip('u', '08:30', '09:30')])).toEqual(['tripsOverlap'])
  })
})

it('unplannedTrips lists what nobody is planned for, by time', () => {
  const trips = [trip('late', '09:00', null), trip('untimed', null, null), trip('early', '07:00', null), trip('taken', '06:00', null), trip('off', '05:00', null, { cancelled: true })]
  expect(unplannedTrips(trips, [shift('a', '06:00', '07:00', { tripIds: ['taken'] })]).map(t => t.id)).toEqual(['early', 'late', 'untimed'])
})

it('tripsWithoutPerson counts trips that are planned but have nobody yet', () => {
  const trips = new Map([trip('a', '07:00', null), trip('b', '08:00', null), trip('off', '09:00', null, { cancelled: true })].map(t => [t.id, t]))
  expect(tripsWithoutPerson(trips, [shift('x', '07:00', '09:00', { tripIds: ['a', 'off'] }), shift('y', '08:00', '09:00', { user_id: 'u1', tripIds: ['b'] })])).toBe(1)
})

it('tripsSpan goes from the first start to the last end', () => {
  expect(tripsSpan([trip('b', '09:00', null), trip('a', '07:00', '08:00')])).toEqual({ start: at('07:00'), end: at('09:00') })
  expect(tripsSpan([])).toEqual({ start: null, end: null })
})

it('tripChanges sends only the difference', () => {
  expect(tripChanges(['a', 'b'], ['b', 'c'])).toEqual({ add: ['c'], remove: ['a'] })
})

describe('quick swap (office#203)', () => {
  const morning = shift('a', '07:00', '12:00', { user_id: 'u1', vehicle_id: 'v1' })
  const afternoon = shift('b', '13:00', '17:00', { user_id: 'u1', vehicle_id: 'v2' })
  const other = shift('c', '11:00', '15:00', { user_id: 'u2', vehicle_id: 'v3' })
  const all = [afternoon, other, morning]

  it('offers what is not over yet, by start time', () => {
    expect(swappable('person', 'u1', all, Date.parse(at('06:00'))).map(s => s.id)).toEqual(['a', 'b'])
    expect(swappable('person', 'u1', all, Date.parse(at('12:00'))).map(s => s.id)).toEqual(['b'])
    expect(swappable('vehicle', 'v3', all, 0).map(s => s.id)).toEqual(['c'])
    expect(swappable('person', null, all, 0)).toEqual([])
  })
  it('names what stands against the replacement, once', () => {
    // u2 works 11:00 to 15:00: one clash, though it touches both shifts.
    expect(swapWarnings('person', 'u2', [morning, afternoon], ctx({ shifts: all })).map(w => w.kind)).toEqual(['person'])
    expect(swapWarnings('person', 'u3', [morning], ctx({ shifts: all }))).toEqual([])
    expect(swapWarnings('person', 'u3', [morning], ctx({ mayDrive: () => false })).map(w => w.kind)).toEqual(['mayNotDrive'])
    expect(swapWarnings('vehicle', 'v3', [morning], ctx({ shifts: all })).map(w => w.kind)).toEqual(['vehicle'])
    expect(swapWarnings('vehicle', 'v9', [morning], ctx({ bookings: [booking({ vehicle_id: 'v9', kind: 'block' })] })).map(w => w.kind)).toEqual(['vehicleAway'])
  })
  it('a trip on the old bus moves along, unless it has started', () => {
    const swapped = { ...morning, vehicle_id: 'v9', tripIds: ['t'], savedVehicleId: 'v1', savedTripIds: ['t'] }
    const on = (over: Partial<PlanTrip>) => kinds(swapped, ctx({ trips: [trip('t', '08:00', '09:00', { vehicle_id: 'v1', ...over })] }))
    expect(on({})).toEqual([])
    expect(on({ started: true })).toEqual(['tripOtherVehicle'])
    expect(on({ vehicle_id: 'v2' })).toEqual(['tripOtherVehicle'])
    // A shift that had no bus takes along the trips on their usual one.
    const first = { ...swapped, savedVehicleId: null }
    const firstOn = (over: Partial<PlanTrip>) => kinds(first, ctx({ trips: [trip('t', '08:00', '09:00', { vehicle_id: 'v1', ...over })] }))
    expect(firstOn({ usualBus: true })).toEqual([])
    expect(firstOn({})).toEqual(['tripOtherVehicle'])
  })
  it('samePlan compares moments, not how they are written', () => {
    expect(samePlan(morning, { ...morning, starts_at: '2026-11-26T07:00:00+00:00' })).toBe(true)
    expect(samePlan(morning, { ...morning, note: 'x' })).toBe(false)
    expect(samePlan(morning, { ...morning, ends_at: at('12:01') })).toBe(false)
  })
})
