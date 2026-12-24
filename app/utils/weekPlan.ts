// The weekly plan (office#202, server#429): regular shifts on some weekdays,
// which the server turns into planned shifts two weeks ahead. Times are
// seconds from midnight of the service day, as in the timetable. What needs
// a look is worked out here; nothing stops a save.
import { indexesToWeekdays, weekdaysToIndexes } from './calendar'

export interface WeeklyShift {
  id: string
  weekdays: number
  user_id: string | null
  vehicle_id: string | null
  start_time: number
  end_time: number
  start_date: string | null
  end_date: string | null
  with_trips: boolean
  skip_national_holidays: boolean
  note: string | null
  updated_at: string
  tripIds: string[]
}

/** A trip of the timetable. */
export interface WeekTrip {
  id: string
  label: string
  /** Its usual vehicle. */
  vehicle_id: string | null
  start: number
  end: number
  /** The weekdays it runs on; 0 when it no longer runs. */
  weekdays: number
}

export interface WeekContext {
  shifts: readonly WeeklyShift[]
  trips: ReadonlyMap<string, WeekTrip>
  mayDrive: (userId: string, vehicleId: string) => boolean | null
  inactiveVehicles: ReadonlySet<string>
}

export type WeekWarning
  = | { kind: 'person' | 'vehicle', other: WeeklyShift, weekdays: number }
    | { kind: 'mayNotDrive' | 'vehicleInactive' | 'tripsGone' }
    | { kind: 'tripOutside' | 'tripNotRunning' | 'tripOtherVehicle', trip: WeekTrip }
    | { kind: 'tripTaken', trip: WeekTrip, other: WeeklyShift, weekdays: number }
    | { kind: 'tripsOverlap', trip: WeekTrip, other: WeekTrip }

type Draft = Pick<WeeklyShift, 'id' | 'weekdays' | 'user_id' | 'vehicle_id' | 'start_time' | 'end_time' | 'start_date' | 'end_date' | 'with_trips' | 'tripIds'>

const DAY = 86_400

/** Whether two weekly shifts are ever in use at the same time of the year. */
function datesMeet(a: Draft, b: Draft): boolean {
  return (!a.start_date || !b.end_date || a.start_date <= b.end_date) && (!b.start_date || !a.end_date || b.start_date <= a.end_date)
}

/** The weekdays of `a` on which it meets `b`, also past midnight and from Sunday to Monday. */
export function clashDays(a: Draft, b: Draft): number {
  if (!datesMeet(a, b)) return 0
  const other = weekdaysToIndexes(b.weekdays).flatMap(d => [d - 7, d, d + 7])
  return indexesToWeekdays(weekdaysToIndexes(a.weekdays).filter(d => other.some(o =>
    d * DAY + a.start_time < o * DAY + b.end_time && o * DAY + b.start_time < d * DAY + a.end_time)))
}

/** What to look at in one weekly shift (also one being typed: it need not be in `ctx.shifts`). */
export function weekWarnings(shift: Draft, ctx: WeekContext): WeekWarning[] {
  const out: WeekWarning[] = []
  const trips = shift.tripIds.flatMap(id => ctx.trips.get(id) ?? [])
  if (shift.with_trips && trips.length === 0) out.push({ kind: 'tripsGone' })
  for (const other of ctx.shifts) {
    if (other.id === shift.id) continue
    const samePerson = !!shift.user_id && other.user_id === shift.user_id
    const sameVehicle = !!shift.vehicle_id && other.vehicle_id === shift.vehicle_id
    const weekdays = samePerson || sameVehicle ? clashDays(shift, other) : 0
    if (weekdays && samePerson) out.push({ kind: 'person', other, weekdays })
    if (weekdays && sameVehicle) out.push({ kind: 'vehicle', other, weekdays })
  }
  if (shift.vehicle_id && ctx.inactiveVehicles.has(shift.vehicle_id)) out.push({ kind: 'vehicleInactive' })
  else if (shift.user_id && shift.vehicle_id && ctx.mayDrive(shift.user_id, shift.vehicle_id) === false) out.push({ kind: 'mayNotDrive' })

  const running: WeekTrip[] = []
  for (const trip of trips) {
    const days = trip.weekdays & shift.weekdays
    if (!days) {
      out.push({ kind: 'tripNotRunning', trip })
      continue
    }
    if (trip.start < shift.start_time || trip.end > shift.end_time) out.push({ kind: 'tripOutside', trip })
    if (shift.vehicle_id && trip.vehicle_id && trip.vehicle_id !== shift.vehicle_id) out.push({ kind: 'tripOtherVehicle', trip })
    for (const other of ctx.shifts) {
      const common = days & other.weekdays
      if (other.id !== shift.id && common && other.tripIds.includes(trip.id) && datesMeet(shift, other)) out.push({ kind: 'tripTaken', trip, other, weekdays: common })
    }
    const other = running.find(x => (x.weekdays & days) !== 0 && x.start < trip.end && trip.start < x.end)
    if (other) out.push({ kind: 'tripsOverlap', trip: other, other: trip })
    running.push(trip)
  }
  return out
}

/** Trips of the timetable with the weekdays on which no weekly shift has them, by start time. */
export function openWeekTrips(trips: Iterable<WeekTrip>, shifts: readonly WeeklyShift[], today: string): { trip: WeekTrip, weekdays: number }[] {
  const planned = new Map<string, number>()
  for (const s of shifts) {
    if (s.end_date && s.end_date < today) continue
    for (const id of s.tripIds) planned.set(id, (planned.get(id) ?? 0) | s.weekdays)
  }
  return [...trips]
    .map(trip => ({ trip, weekdays: trip.weekdays & ~(planned.get(trip.id) ?? 0) }))
    .filter(x => x.weekdays !== 0)
    .sort((a, b) => byWeekTripStart(a.trip, b.trip))
}

export function byWeekTripStart(a: WeekTrip, b: WeekTrip): number {
  return a.start - b.start || a.label.localeCompare(b.label)
}

/** From the first start to the last end of these trips, for empty time fields: whole minutes that hold them all. */
export function weekTripsSpan(trips: readonly WeekTrip[]): { start: number | null, end: number | null } {
  if (trips.length === 0) return { start: null, end: null }
  return { start: Math.floor(Math.min(...trips.map(t => t.start)) / 60) * 60, end: Math.ceil(Math.max(...trips.map(t => t.end)) / 60) * 60 }
}
