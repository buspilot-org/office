// The line of a route pattern, recorded from one drive (office#219,
// server#488; server README, "Recording a pattern's line"). A pattern without
// a line has times, but no live bus. Someone drives it once; an owner or
// editor then looks at the line on the map and uses it or not.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '~/types/database.types'
import type { LngLat } from './wkb'

/** A drive that is planned, running, or waits for a decision, with its trip. */
export interface RecordingRow {
  id: string
  pattern_id: string
  status: 'recording' | 'review' | 'converted' | 'discarded'
  created_at: string
  trip: {
    id: string
    status: 'planned' | 'active' | 'completed' | 'cancelled'
    service_date: string
    vehicle_id: string | null
  } | null
  pattern: { name: string, route_id: string, archived_at: string | null, route: { name: unknown } | null } | null
}

// Read through the staff view: riders may not read a trip's vehicle, so the
// API roles cannot select it on trip_instance (server#87).
export const RECORDING_SELECT: string = 'id, pattern_id, status, created_at, '
  + 'trip:staff_trip_instance(id, status, service_date, vehicle_id), '
  + 'pattern:trip_pattern!inner(name, route_id, archived_at, route(name))'

/** missed: planned for a day that is over, and never driven. */
export type DriveState = 'planned' | 'active' | 'missed'
export function driveState(r: Pick<RecordingRow, 'trip'>, today: string): DriveState {
  if (r.trip?.status === 'active') return 'active'
  return r.trip && r.trip.service_date < today ? 'missed' : 'planned'
}

export interface ProposedStop {
  sequence: number
  stopId: string
  /** Metres along the line; null: the bus did not come near it in the order of the stops. */
  distM: number | null
  /** Metres from the stop to the line. */
  offM: number | null
}

/** What route_recording_line() answers: the line a drive would give its pattern. */
export interface ProposedLine {
  line: LngLat[] | null
  lengthM: number | null
  stops: ProposedStop[]
  problem: string | null
  /** The patterns that would get the line, this one included. */
  patternIds: string[]
  /** Stands for exactly this line: accept_route_recording takes only the one that was looked at. */
  version: string
}

const numberOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function parseProposedLine(data: unknown): ProposedLine | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  if (typeof d.version !== 'string' || !Array.isArray(d.stops)) return null
  const geometry = d.line as { type?: unknown, coordinates?: unknown } | null | undefined
  return {
    line: geometry?.type === 'LineString' && Array.isArray(geometry.coordinates)
      ? (geometry.coordinates as number[][]).map(([lng, lat]) => [lng!, lat!])
      : null,
    lengthM: numberOrNull(d.length_m),
    stops: (d.stops as Record<string, unknown>[]).map(s => ({
      sequence: Number(s.sequence),
      stopId: String(s.stop_id),
      distM: numberOrNull(s.dist_m),
      offM: numberOrNull(s.off_m),
    })),
    problem: typeof d.problem === 'string' ? d.problem : null,
    patternIds: Array.isArray(d.pattern_ids) ? d.pattern_ids.map(String) : [],
    version: d.version,
  }
}

/**
 * From this distance on, a stop is pointed out. The server takes any stop
 * within 100 m as reached, so a drive that ended 65 m before the last stop
 * has no `problem` although its line is too short. The kerb, the width of a
 * road and an ordinary position error stay below it.
 */
export const FAR_FROM_LINE_M = 30

/** unknown: there is no line to measure from. */
export type StopFit = 'near' | 'far' | 'missed' | 'unknown'
export function stopFit(stop: ProposedStop, hasLine: boolean): StopFit {
  if (!hasLine) return 'unknown'
  if (stop.distM === null) return 'missed'
  return (stop.offM ?? 0) >= FAR_FROM_LINE_M ? 'far' : 'near'
}

/**
 * Why the server refused a decision, as a key under `routeLine.error`; null:
 * show the error as it is.
 * - changed: late positions or a moved stop gave another line: look again;
 * - running: a trip of a pattern that would get the line runs;
 * - archived: the pattern is not in use;
 * - decided: someone has decided already;
 * - notAllowed: only owners and editors decide.
 */
export type DecisionError = 'changed' | 'running' | 'archived' | 'decided' | 'notAllowed'
export function decisionError(err: unknown): DecisionError | null {
  const { code, message } = (err ?? {}) as { code?: string, message?: string }
  switch (code) {
    case '40001':
    case '23514': return 'changed'
    case '55006': return 'running'
    case '55000': return message?.includes('archived') ? 'archived' : 'decided'
    case '42501': return 'notAllowed'
    default: return null
  }
}

/** Why a drive could not be planned, as a key under `routeLine.planError`; null: show the error as it is. */
export type PlanDriveError = 'gone' | 'busGone' | 'archived' | 'tooFew' | 'notAllowed'
export function planDriveError(err: unknown): PlanDriveError | null {
  const { code, message } = (err ?? {}) as { code?: string, message?: string }
  switch (code) {
    case 'P0002': return message?.includes('pattern') ? 'gone' : 'busGone'
    case '23503': return 'busGone'
    case '55000': return message?.includes('archived') ? 'archived' : null
    case '22023': return message?.includes('two stops') ? 'tooFew' : null
    case '42501': return 'notAllowed'
    default: return null
  }
}

/** How many drives for this pattern's line are planned or running. Such a trip names no pattern, so counting the pattern's runs misses it. */
export async function openDrives(supabase: SupabaseClient<Database>, patternId: string): Promise<number> {
  const { count, error } = await supabase.from('route_recording').select('id', { count: 'exact', head: true }).eq('pattern_id', patternId).eq('status', 'recording')
  if (error) throw error
  return count ?? 0
}
