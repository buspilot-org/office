// View model for the Status page (office#22): is every bus visible to riders
// today? Combines the engine's system check (GET /v1/staff/operators/:id/status,
// server#31, status codes only) with the open shifts and the crew's last
// check from the database. Everything here is codes; the page turns them
// into plain words (i18n keys under status.*).

import { sharedBuses } from './shiftOverlap'

/** Buspilot itself, as the engine reports it. */
export interface EngineService {
  status: 'ok' | 'degraded'
  positions: 'ok' | 'not_ready'
  database: 'ok' | 'unreachable'
  riderData: 'fresh' | 'stale' | 'not_loaded'
  /** dry_run: the engine works out alerts but does not send them to phones (ALERTS_DRY_RUN). */
  push: 'available' | 'off' | 'dry_run'
}

export interface EngineVehicle {
  id: string
  followed: boolean
  shiftId?: string | null
  position?: { status: 'received' | 'old' | 'none', receivedAt: string | null, fixAt: string | null, ageS: number | null, fixAgeS?: number | null, from: string | null }
  trip?: {
    status: 'running' | 'due' | 'later' | 'none'
    reason: 'no_trip_today' | 'no_trip_left_today' | 'other_vehicles' | null
    /** own: set for this bus (or running on it); any: any bus of the operator may run it. */
    forVehicle?: 'own' | 'any'
    tripInstanceId?: string
    kind?: 'scheduled' | 'live'
    routeName?: unknown
    routeShortName?: string | null
    title?: unknown
    startsAt?: string
    startedAt?: string | null
  }
  riders?: {
    status: 'visible' | 'not_visible' | 'no_trip' | 'unknown'
    reason: 'route_inactive' | 'trip_hidden' | 'no_audience' | 'no_members' | 'not_loaded' | null
    public: boolean
    audiences: number
    members: number
    followers: number
  }
}

export interface EngineStatus {
  v: number
  generatedAt: string
  service: EngineService
  vehicles: EngineVehicle[]
}

export interface ShiftCheckResult {
  v: number
  status: 'ok' | 'warn'
  items: Record<string, 'ok' | 'warn' | 'skipped'>
  first?: string | null
}

export interface OpenShiftRow {
  id: string
  vehicle_id: string | null
  started_at: string
  started_by: string | null
  /** The phone that sends the bus's position in this shift, if any. */
  tracking_device_id?: string | null
  shift_crew: { user_id: string, role: 'driver' | 'assistant', left_at: string | null }[]
  /** One row per shift; PostgREST embeds it as a list (composite foreign key). */
  shift_check: ShiftCheckRow[] | ShiftCheckRow | null
}

export interface ShiftCheckRow {
  checked_at: string
  status: 'ok' | 'warn'
  result: ShiftCheckResult
}

export interface VehicleRow {
  id: string
  name: string
  /** false: a phone that stays in the bus sends (no shift needed). */
  sign_in_required?: boolean
}

/** What Buspilot itself says, worst first; empty: working normally. */
export type ServiceProblem = 'unreachable' | 'signed_out' | 'not_ready' | 'database' | 'rider_data' | 'push' | 'push_dry_run'

/**
 * - `unreachable`: Office could not reach the engine (network, or the engine is down).
 * - otherwise the engine's own warnings.
 */
export function serviceProblems(service: EngineService | null, unreachable: boolean, signedOut = false): ServiceProblem[] {
  if (signedOut) return ['signed_out']
  if (unreachable || !service) return ['unreachable']
  const out: ServiceProblem[] = []
  if (service.positions !== 'ok') out.push('not_ready')
  if (service.database !== 'ok') out.push('database')
  if (service.riderData !== 'fresh') out.push('rider_data')
  if (service.push === 'dry_run') out.push('push_dry_run')
  else if (service.push !== 'available') out.push('push')
  return out
}

/** One problem on a bus, with what to do (i18n key status.problem.<kind>). */
export type VehicleProblem =
  | 'no_position' // the bus's own trip runs or is due, its shift is open, and no recent position
  | 'no_shift' // the bus's own trip runs or is due, nobody started a shift (and no position)
  | 'no_position_bus_phone' // the same for a bus whose phone stays in it (no shift needed)
  | 'two_shifts' // two drivers' shifts are open and both phones send: riders see the timetable only (office#189)
  | 'one_driver_two_shifts' // the same, but one person started on two phones
  | 'riders_no_audience'
  | 'riders_no_members'
  | 'riders_route_inactive'
  | 'riders_trip_hidden'
  | 'check_warn' // the crew's check found something

export interface StatusShift {
  id: string
  since: string
  driverId: string | null
  assistantIds: string[]
  /** The crew's check of the phone. */
  check: { at: string, status: 'ok' | 'warn', first: string | null, warnings: string[] } | null
}

export interface VehicleStatusRow {
  vehicleId: string
  name: string
  /** Not followed by the engine (inactive, or not loaded yet) or the engine is unreachable. */
  known: boolean
  /** Open shifts, oldest first. More than one when a driver started without signal (office#189). */
  shifts: StatusShift[]
  /** ageS: the older of arrival and fix (a phone without a new fix resends its last one). */
  position: { status: 'received' | 'old' | 'none', ageS: number | null } | null
  trip: EngineVehicle['trip'] | null
  riders: 'yes' | 'no' | 'no_trip' | 'unknown'
  problems: VehicleProblem[]
}

/** Check items in the order the crew app shows them. */
export const CHECK_ITEMS = ['location', 'connection', 'battery', 'received', 'trip', 'riders'] as const

function checkOf(s: OpenShiftRow): StatusShift['check'] {
  const raw = s.shift_check
  const c = Array.isArray(raw) ? raw[0] : raw
  if (!c) return null
  const items = c.result?.items ?? {}
  const warnings = CHECK_ITEMS.filter(k => items[k] === 'warn')
  return { at: c.checked_at, status: c.status, first: c.result?.first ?? warnings[0] ?? null, warnings }
}

function statusShift(s: OpenShiftRow): StatusShift {
  const crew = s.shift_crew.filter(c => c.left_at === null)
  return {
    id: s.id,
    since: s.started_at,
    driverId: crew.find(c => c.role === 'driver')?.user_id ?? s.started_by,
    assistantIds: crew.filter(c => c.role === 'assistant').map(c => c.user_id),
    check: checkOf(s),
  }
}

/**
 * One row per active vehicle, problems first, then by name. Problems that
 * need someone now (no position, no shift) only for the bus's own trip: a
 * trip any bus may run is due for every bus without a trip, and must not
 * raise an alarm on each of them. A riders problem of such a trip shows
 * once, on the first bus (by name) that lists it.
 */
export function buildStatusRows(
  vehicles: readonly VehicleRow[],
  shifts: readonly OpenShiftRow[],
  engine: EngineStatus | null,
): VehicleStatusRow[] {
  const byVehicle = new Map((engine?.vehicles ?? []).map(v => [v.id, v]))
  const oldestFirst = [...shifts].sort((a, b) => a.started_at.localeCompare(b.started_at) || a.id.localeCompare(b.id))
  const shared = sharedBuses(shifts)
  const ridersShown = new Set<string>()
  const byName = [...vehicles].sort((a, b) => a.name.localeCompare(b.name, 'ja'))
  const rows = byName.map((v): VehicleStatusRow => {
    const e = byVehicle.get(v.id)
    const open = oldestFirst.filter(s => s.vehicle_id === v.id)
    const statusShifts = open.map(statusShift)
    const known = !!e?.followed
    const trip = known ? e?.trip ?? null : null
    const riders = known && e?.riders
      ? (e.riders.status === 'visible' ? 'yes' : e.riders.status === 'not_visible' ? 'no' : e.riders.status)
      : 'unknown'
    const p = known ? e?.position : undefined
    const position = p ? { status: p.status, ageS: p.ageS === null ? null : Math.max(p.ageS, p.fixAgeS ?? 0) } : null
    const problems: VehicleProblem[] = []
    const own = trip?.forVehicle !== 'any'
    const now = trip?.status === 'running' || trip?.status === 'due'
    if (shared.has(v.id)) {
      const drivers = new Set(open.filter(s => s.tracking_device_id).map(s => statusShift(s).driverId))
      problems.push(drivers.size === 1 && !drivers.has(null) ? 'one_driver_two_shifts' : 'two_shifts')
    }
    else if (now && own && position && position.status !== 'received') {
      problems.push(open.length > 0 ? 'no_position' : v.sign_in_required === false ? 'no_position_bus_phone' : 'no_shift')
    }
    const tripKey = trip?.tripInstanceId
    if (riders === 'no' && e?.riders?.reason && (own || !tripKey || !ridersShown.has(tripKey))) {
      const map: Record<string, VehicleProblem> = {
        no_audience: 'riders_no_audience',
        no_members: 'riders_no_members',
        route_inactive: 'riders_route_inactive',
        trip_hidden: 'riders_trip_hidden',
      }
      const problem = map[e.riders.reason]
      if (problem) problems.push(problem)
    }
    if (riders === 'no' && tripKey) ridersShown.add(tripKey)
    if (statusShifts.some(s => s.check?.status === 'warn')) problems.push('check_warn')
    return {
      vehicleId: v.id,
      name: v.name,
      known,
      shifts: statusShifts,
      position,
      trip,
      riders,
      problems,
    }
  })
  // Stable: by name within each group.
  return [...rows.filter(r => r.problems.length > 0), ...rows.filter(r => r.problems.length === 0)]
}

/** Whole minutes for "2 min ago" (0 below a minute). */
export function minutesAgo(ageS: number | null): number | null {
  return ageS === null ? null : Math.floor(ageS / 60)
}

/**
 * The engine's base URL: NUXT_PUBLIC_ENGINE_URL, else derived from the
 * positions URL (…/v1/positions), which Office already has for the phone
 * setup QR code. Empty: not configured.
 */
export function engineBaseUrl(engineUrl: string, positionsUrl: string): string {
  // Keep in step with scripts/write-headers.mjs (CSP connect-src).
  const explicit = engineUrl.trim().replace(/\/+$/, '')
  if (explicit) return explicit
  const m = /^(https?:\/\/[^?#]+?)\/v1\/positions\/?$/.exec(positionsUrl.trim())
  return m?.[1] ?? ''
}
