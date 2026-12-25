// View model for the Today page: trip instances grouped per vehicle, the
// current stop, the delay, and warnings that need someone.

import { dateInTimeZone, zonedInstant } from './time'

export interface StopEventLike {
  stop_sequence: number
  state: 'upcoming' | 'approaching' | 'arrived' | 'departed' | 'passed'
  eta: string | null
  arrived_at?: string | null
}

export interface InstanceLike {
  id: string
  service_date: string
  status: 'planned' | 'active' | 'completed' | 'cancelled'
  vehicle_id: string | null
  off_route_since: string | null
  last_confirmed_stop_sequence: number | null
  start_time: number | null
  stop_events: StopEventLike[]
}

export interface VehicleStateLike {
  vehicle_id: string
  recorded_at: string
}

export type Warning =
  | { kind: 'off_route', tripInstanceId: string, vehicleId: string | null, since: string }
  | { kind: 'stale_position', tripInstanceId: string, vehicleId: string, lastSeen: string | null }
  | { kind: 'two_shifts', tripInstanceId: string, vehicleId: string }

const NONE_SHARED: ReadonlySet<string> = new Set()

/**
 * Off route: an active trip with `off_route_since` set (the engine sets it).
 * Stale position: an active trip whose vehicle has no position, or one older
 * than `staleSeconds`. On a bus two shifts share (office#189) that is no
 * fault of a phone: the engine uses neither position until one shift ends.
 */
export function computeWarnings(
  instances: readonly InstanceLike[],
  states: readonly VehicleStateLike[],
  now: Date,
  staleSeconds: number,
  shared: ReadonlySet<string> = NONE_SHARED,
): Warning[] {
  const stateByVehicle = new Map(states.map(s => [s.vehicle_id, s]))
  const warnings: Warning[] = []
  for (const inst of instances) {
    if (inst.status !== 'active') continue
    if (inst.off_route_since) {
      warnings.push({ kind: 'off_route', tripInstanceId: inst.id, vehicleId: inst.vehicle_id, since: inst.off_route_since })
    }
    if (inst.vehicle_id) {
      const state = stateByVehicle.get(inst.vehicle_id)
      const age = state ? (now.getTime() - new Date(state.recorded_at).getTime()) / 1000 : Infinity
      if (age > staleSeconds && shared.has(inst.vehicle_id)) {
        warnings.push({ kind: 'two_shifts', tripInstanceId: inst.id, vehicleId: inst.vehicle_id })
      }
      else if (age > staleSeconds) {
        warnings.push({
          kind: 'stale_position',
          tripInstanceId: inst.id,
          vehicleId: inst.vehicle_id,
          lastSeen: state?.recorded_at ?? null,
        })
      }
    }
  }
  return warnings
}

/** When a trip should start: by the timetable, else an extra run's planned (else earliest) start; null: not known here. */
export function plannedStartOf(
  i: Pick<InstanceLike, 'service_date' | 'start_time'> & { planned_start?: string | null, not_before?: string | null },
  timeZone: string,
): Date | null {
  if (i.start_time !== null) return zonedInstant(i.service_date, i.start_time, timeZone)
  const live = i.planned_start ?? i.not_before
  return live ? new Date(live) : null
}

/** Riders are told of a cancelled trip only once it leaves within this time (the engine's cancelLookaheadS). */
const CANCEL_NOTICE_MS = 24 * 3600_000

/**
 * When riders who follow a trip that has not started hear that it is
 * cancelled (office#225): `soon` (at once), `later` (the engine waits until it
 * leaves within 24 hours, then tells them at its next full read, at most 6
 * hours after that), or `past` (the start has passed: only those at stops
 * where the bus is still to come).
 */
export function cancelNotice(start: Date, now: Date): 'soon' | 'later' | 'past' {
  const ahead = start.getTime() - now.getTime()
  if (ahead <= 0) return 'past'
  return ahead > CANCEL_NOTICE_MS ? 'later' : 'soon'
}

/** A timetable trip that can still be cancelled: not started, not ended. */
export function canCancelTrip(i: { kind: string, status: string }): boolean {
  return i.kind === 'scheduled' && i.status === 'planned'
}

/** A trip that starts within this time counts as due (as the engine's window). */
const DUE_SOON_MS = 15 * 60_000

/**
 * A bus outside its trips (office#18): where it is then is nobody's business,
 * so the page only says that it is off duty and when the trip before ended.
 * Null while a trip runs, just ended, or should be about to start (also when
 * no position says so, or its start is not known). `endedAt` only when that
 * was today.
 */
export function offDuty(
  state: { phase: string, last_trip_ended_at: string | null } | undefined,
  trips: readonly (Pick<InstanceLike, 'status' | 'service_date' | 'start_time'> & { planned_start?: string | null, not_before?: string | null })[],
  now: Date,
  timeZone: string,
): { endedAt: string | null } | null {
  if (state?.phase !== 'off_duty') return null
  const due = trips.some((i) => {
    if (i.status !== 'planned') return i.status === 'active'
    const start = plannedStartOf(i, timeZone)
    return !start || start.getTime() <= now.getTime() + DUE_SOON_MS
  })
  if (due) return null
  const ended = state.last_trip_ended_at
  return { endedAt: ended && dateInTimeZone(new Date(ended), timeZone) === dateInTimeZone(now, timeZone) ? ended : null }
}

const REACHED = new Set(['arrived', 'departed', 'passed'])
const NONE: ReadonlySet<number> = new Set()

/**
 * The stop_sequence the bus is at or last passed, or null before the first
 * stop. Of the stops in any order (`anyOrder`, their sequences), the one the
 * bus came to last, which need not be the highest.
 */
export function currentStopSequence(inst: Pick<InstanceLike, 'last_confirmed_stop_sequence' | 'stop_events'>, anyOrder: ReadonlySet<number> = NONE): number | null {
  const served = inst.stop_events.filter(e => anyOrder.has(e.stop_sequence) && REACHED.has(e.state) && e.arrived_at)
  if (served.length > 0) return served.reduce((a, b) => (new Date(b.arrived_at!).getTime() > new Date(a.arrived_at!).getTime() ? b : a)).stop_sequence
  if (inst.last_confirmed_stop_sequence !== null) return inst.last_confirmed_stop_sequence
  const reached = inst.stop_events.filter(e => REACHED.has(e.state)).map(e => e.stop_sequence)
  return reached.length > 0 ? Math.max(...reached) : null
}

/**
 * Delay in whole minutes at the next stop that has an ETA: ETA minus the
 * planned arrival (service date + trip start, or the planned start of an extra
 * run, + the stop's arrival offset).
 * Null when there is no ETA or no schedule to compare with.
 */
export function delayMinutes(
  inst: Pick<InstanceLike, 'service_date' | 'start_time' | 'stop_events'> & { planned_start?: string | null },
  arrivalOffsets: ReadonlyMap<number, number>,
  timeZone: string,
): number | null {
  if (inst.start_time === null && !inst.planned_start) return null
  const next = [...inst.stop_events]
    .sort((a, b) => a.stop_sequence - b.stop_sequence)
    .find(e => (e.state === 'upcoming' || e.state === 'approaching') && e.eta)
  if (!next?.eta) return null
  const offset = arrivalOffsets.get(next.stop_sequence)
  if (offset === undefined) return null
  const planned = inst.start_time !== null
    ? zonedInstant(inst.service_date, inst.start_time + offset, timeZone).getTime()
    : new Date(inst.planned_start!).getTime() + offset * 1000
  return Math.round((new Date(next.eta).getTime() - planned) / 60_000)
}

/** Groups items by vehicle id; items without a vehicle go under `null`, listed last. */
export function groupByVehicle<T extends { vehicle_id: string | null }>(items: readonly T[]): Map<string | null, T[]> {
  const groups = new Map<string | null, T[]>()
  for (const item of items) {
    const list = groups.get(item.vehicle_id) ?? []
    list.push(item)
    groups.set(item.vehicle_id, list)
  }
  const unassigned = groups.get(null)
  if (unassigned) {
    groups.delete(null)
    groups.set(null, unassigned)
  }
  return groups
}

/** Late by at least this many minutes counts as "delayed" (as in the rider app). */
export const DELAY_THRESHOLD_MINUTES = 3

/** What a running trip's status chip says (brand Colour and Web boards). */
export type LiveStatus = 'onTime' | 'delayed' | 'arriving' | 'unknown'
/**
 * Every status chip: a running trip's live status, or the trip's status.
 * 'active' (運行中) is for a running trip whose delay is not known yet.
 */
export type ChipStatus = LiveStatus | 'active' | 'planned' | 'completed' | 'cancelled'

/**
 * The chip for [inst]: for an active trip 位置不明 (off route or no recent
 * position), まもなく到着 (approaching its next stop), 遅れ N分 (late by
 * DELAY_THRESHOLD_MINUTES or more) or 時刻どおり, in that order, the same
 * order as the rider app; 運行中 while the delay is not known. Otherwise the
 * trip status. [delay] is the trip's delay in minutes, if known. The next
 * stop is any of the stops in any order (`anyOrder`) once only those are left.
 */
export function chipStatus(
  inst: Pick<InstanceLike, 'status' | 'stop_events'>,
  delay: number | null,
  positionUnknown: boolean,
  anyOrder: ReadonlySet<number> = NONE,
): ChipStatus {
  if (inst.status !== 'active') return inst.status
  if (positionUnknown) return 'unknown'
  const open = [...inst.stop_events]
    .sort((a, b) => a.stop_sequence - b.stop_sequence)
    .filter(e => e.state === 'upcoming' || e.state === 'approaching')
  const next = open[0] && anyOrder.has(open[0].stop_sequence) ? open : open.slice(0, 1)
  if (next.some(e => e.state === 'approaching')) return 'arriving'
  if (delay === null) return 'active'
  if (delay >= DELAY_THRESHOLD_MINUTES) return 'delayed'
  return 'onTime'
}
