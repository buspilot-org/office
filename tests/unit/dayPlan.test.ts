import { describe, expect, it } from 'vitest'
import { planWarnings, tripChanges, tripsSpan, tripsWithoutPerson, unplannedTrips } from '../../app/utils/dayPlan'
import type { PlanBooking, PlanContext, PlannedShift, PlanTrip } from '../../app/utils/dayPlan'

const at = (hhmm: string) => `2026-11-26T${hhmm}:00.000Z`
const shift = (id: string, from: string, to: string, over: Partial<PlannedShift> = {}): PlannedShift => ({
  id, service_date: '2026-11-26', user_id: null, vehicle_id: null, starts_at: at(from), ends_at: at(to), note: null, updated_at: '', tripIds: [], ...over,
})
const trip = (id: string, from: string | null, to: string | null, over: Partial<PlanTrip> = {}): PlanTrip => ({
  id, label: id, vehicle_id: null, start: from && at(from), end: to && at(to), cancelled: false, ...over,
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
