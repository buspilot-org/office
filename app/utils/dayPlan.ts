// The plan for a day (配車, office#24): who drives which vehicle when, with
// which trips (`planned_shift`, `planned_shift_trip`). What needs a look is
// worked out here from the day's data; nothing stops a save, the person
// planning decides.
import { overlaps } from './booking'

export interface PlannedShift {
  id: string
  service_date: string
  user_id: string | null
  vehicle_id: string | null
  starts_at: string
  ends_at: string
  note: string | null
  updated_at: string
  tripIds: string[]
  /** Filled from the weekly plan (office#202), and whether a person changed it since. */
  weekly_shift_id: string | null
  changed_by_hand: boolean
  /** Timetable trips it gets the day before, when the day's trips are made. */
  laterTripIds: string[]
}

/** A trip of the day; start and end as planned, null when not known. */
export interface PlanTrip {
  id: string
  label: string
  vehicle_id: string | null
  start: string | null
  end: string | null
  cancelled: boolean
  /** Under way or over: a change of the plan no longer moves it. */
  started: boolean
  /** On its usual bus of the timetable, no other one chosen for the day. */
  usualBus: boolean
}

export interface PlanBooking {
  id: string
  vehicle_id: string
  kind: 'booking' | 'block'
  starts_at: string
  ends_at: string
  purpose: string
  driver_id: string | null
}

export interface PlanContext {
  shifts: readonly PlannedShift[]
  trips: ReadonlyMap<string, PlanTrip>
  /** Not cancelled ones. */
  bookings: readonly PlanBooking[]
  /** Whether the person may start a shift on the vehicle; null when not known. */
  mayDrive: (userId: string, vehicleId: string) => boolean | null
  /** Vehicles out of use: nobody can start a shift on them. */
  inactiveVehicles: ReadonlySet<string>
}

export type PlanWarning
  = | { kind: 'person' | 'vehicle', other: PlannedShift }
    | { kind: 'vehicleBooked' | 'vehicleAway' | 'personBooked', booking: PlanBooking }
    | { kind: 'mayNotDrive' | 'vehicleInactive' }
    | { kind: 'tripOutside' | 'tripOtherVehicle' | 'tripCancelled', trip: PlanTrip }
    | { kind: 'tripsOverlap', trip: PlanTrip, other: PlanTrip }

type Draft = Pick<PlannedShift, 'id' | 'user_id' | 'vehicle_id' | 'starts_at' | 'ends_at' | 'tripIds'> & {
  /** The vehicle it has now: when it changes, the server moves the trips on it that have not started (server#430). */
  savedVehicleId?: string | null
  savedTripIds?: readonly string[]
}

/** What to look at in one planned shift (also one being typed: it need not be in `ctx.shifts`). */
export function planWarnings(shift: Draft, ctx: PlanContext): PlanWarning[] {
  const out: PlanWarning[] = []
  for (const other of ctx.shifts) {
    if (other.id === shift.id || !overlaps(shift.starts_at, shift.ends_at, other.starts_at, other.ends_at)) continue
    if (shift.user_id && other.user_id === shift.user_id) out.push({ kind: 'person', other })
    if (shift.vehicle_id && other.vehicle_id === shift.vehicle_id) out.push({ kind: 'vehicle', other })
  }
  for (const b of ctx.bookings) {
    if (!overlaps(shift.starts_at, shift.ends_at, b.starts_at, b.ends_at)) continue
    const samePerson = !!shift.user_id && b.driver_id === shift.user_id
    // The booking of this bus by this driver is this shift.
    if (b.vehicle_id === shift.vehicle_id) {
      if (b.kind === 'block') out.push({ kind: 'vehicleAway', booking: b })
      else if (!samePerson) out.push({ kind: 'vehicleBooked', booking: b })
    }
    else if (samePerson && b.kind === 'booking') out.push({ kind: 'personBooked', booking: b })
  }
  if (shift.vehicle_id && ctx.inactiveVehicles.has(shift.vehicle_id)) out.push({ kind: 'vehicleInactive' })
  else if (shift.user_id && shift.vehicle_id && ctx.mayDrive(shift.user_id, shift.vehicle_id) === false) out.push({ kind: 'mayNotDrive' })

  const trips = shift.tripIds.flatMap(id => ctx.trips.get(id) ?? [])
  const running: PlanTrip[] = []
  for (const trip of trips) {
    if (trip.cancelled) {
      out.push({ kind: 'tripCancelled', trip })
      continue
    }
    const moves = !trip.started && !!shift.savedTripIds?.includes(trip.id)
      && (shift.savedVehicleId ? trip.vehicle_id === shift.savedVehicleId : trip.usualBus)
    if (shift.vehicle_id && trip.vehicle_id && trip.vehicle_id !== shift.vehicle_id && !moves) out.push({ kind: 'tripOtherVehicle', trip })
    const before = trip.start && Date.parse(trip.start) < Date.parse(shift.starts_at)
    const after = Date.parse(trip.end ?? trip.start ?? '') > Date.parse(shift.ends_at)
    if (before || after) out.push({ kind: 'tripOutside', trip })
    if (trip.start && trip.end) {
      const other = running.find(x => overlaps(trip.start!, trip.end!, x.start!, x.end!))
      if (other) out.push({ kind: 'tripsOverlap', trip: other, other: trip })
      running.push(trip)
    }
  }
  return out
}

/** Trips in no planned shift yet, by start time. */
export function unplannedTrips(trips: Iterable<PlanTrip>, shifts: readonly PlannedShift[]): PlanTrip[] {
  const planned = new Set(shifts.flatMap(s => s.tripIds))
  return [...trips].filter(t => !t.cancelled && !planned.has(t.id)).sort(byStart)
}

/** How many trips are in a planned shift that has no person yet. */
export function tripsWithoutPerson(trips: ReadonlyMap<string, PlanTrip>, shifts: readonly PlannedShift[]): number {
  return shifts.filter(s => !s.user_id).flatMap(s => s.tripIds).filter(id => trips.get(id)?.cancelled === false).length
}

export function byStart(a: PlanTrip, b: PlanTrip): number {
  if (a.start === b.start) return a.label.localeCompare(b.label)
  // Without a time: last.
  if (!a.start || !b.start) return a.start ? -1 : 1
  return Date.parse(a.start) - Date.parse(b.start)
}

/** From the first start to the last end of these trips, for empty time fields. */
export function tripsSpan(trips: readonly PlanTrip[]): { start: string | null, end: string | null } {
  const starts = trips.flatMap(t => t.start ?? []).sort()
  const ends = trips.flatMap(t => t.end ?? t.start ?? []).sort()
  return { start: starts[0] ?? null, end: ends.at(-1) ?? null }
}

type PlanFields = Pick<PlannedShift, 'user_id' | 'vehicle_id' | 'starts_at' | 'ends_at' | 'note'>
/** Whether a form holds what is saved already. */
export function samePlan(a: PlanFields, b: PlanFields): boolean {
  return a.user_id === b.user_id && a.vehicle_id === b.vehicle_id && a.note === b.note
    && Date.parse(a.starts_at) === Date.parse(b.starts_at) && Date.parse(a.ends_at) === Date.parse(b.ends_at)
}

/** Which trips to add to and take out of a planned shift. */
export function tripChanges(saved: readonly string[], chosen: readonly string[]): { add: string[], remove: string[] } {
  return { add: chosen.filter(id => !saved.includes(id)), remove: saved.filter(id => !chosen.includes(id)) }
}

// Quick swap (office#203): someone is off sick or a bus stays in the depot;
// their planned shifts of one day go to another person or vehicle.

export type SwapKind = 'person' | 'vehicle'
export const SWAP_COLUMN = { person: 'user_id', vehicle: 'vehicle_id' } as const

/** The day's shifts of a person or vehicle that are not over yet, by start time. */
export function swappable(kind: SwapKind, from: string | null, shifts: readonly PlannedShift[], now: number): PlannedShift[] {
  if (!from) return []
  return shifts.filter(s => s[SWAP_COLUMN[kind]] === from && Date.parse(s.ends_at) > now)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
}

/** What stands against giving these shifts to `to`: clashes of the person or vehicle, and who may not drive what. */
export function swapWarnings(kind: SwapKind, to: string, shifts: readonly PlannedShift[], ctx: PlanContext): PlanWarning[] {
  const kinds: readonly PlanWarning['kind'][] = kind === 'person'
    ? ['person', 'personBooked', 'mayNotDrive']
    : ['vehicle', 'vehicleBooked', 'vehicleAway', 'vehicleInactive', 'mayNotDrive']
  const seen = new Set<string>()
  return shifts
    .flatMap(s => planWarnings({ ...s, [SWAP_COLUMN[kind]]: to, tripIds: [] }, ctx))
    .filter((w) => {
      const key = `${w.kind} ${'other' in w ? w.other.id : 'booking' in w ? w.booking.id : ''}`
      if (!kinds.includes(w.kind) || seen.has(key)) return false
      seen.add(key)
      return true
    })
}
