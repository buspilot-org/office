// What the Today page reads on each refresh (office#115). For owners and
// editors, the engine's staff stream (utils/staffStream.ts, server#286) says
// when to read; without it (drivers, or the stream down) the page polls. It
// reads only what changes during the day:
//
// - when trips change (or every 30 s without the stream; positions at most
//   every 30 s while buses move): today's trip instances (with their stop
//   events), tomorrow's timetable trips (office#225) and the vehicles' last
//   positions;
// - every 10 minutes: live trips planned for later days and their stops;
// - once per operator, user and service date: the schedule, which calendars
//   run, vehicles, routes, stops, audiences and pattern stops.
//
// A save on the page, the refresh button and the day change read everything
// again. A hidden tab does not poll; it reads once when it comes back.

export const POLL_MS = 30_000
export const UPCOMING_REFRESH_MS = 10 * 60_000
/**
 * A load running this long is taken as hung (supabase-js has no timeout, and
 * a request can hang after sleep or a network change): the next poll starts
 * a new one, which makes the hung one stale.
 */
export const STUCK_MS = 2 * POLL_MS

/** What was read last, so the next refresh knows what it can skip. */
export interface TodayLoaded {
  /** todayKey() of the last full read, null before one or after invalidate. */
  staticKey: string | null
  /** todayKey() of the last read of upcoming live trips. */
  upcomingKey: string | null
  /** When upcoming live trips were read (ms since epoch). */
  upcomingAt: number
}

export const nothingLoaded = (): TodayLoaded => ({ staticKey: null, upcomingKey: null, upcomingAt: 0 })

/**
 * What the static data depends on: the operator, the service date, and who
 * reads (drivers see their own vehicles and no audiences).
 */
export function todayKey(operatorId: string, serviceDate: string, driver: boolean, userId: string | null | undefined): string {
  return [operatorId, serviceDate, driver ? 'driver' : 'staff', driver ? userId ?? '' : ''].join('|')
}

export interface RefreshPlan {
  /** Schedule, calendars running today, vehicles, routes, stops, audiences, pattern stops. */
  static: boolean
  /** Live trips on later days and the planned stops of every live trip. */
  upcoming: boolean
}

/** Which parts a refresh reads besides today's instances and vehicle positions. */
export function refreshPlan(loaded: TodayLoaded, key: string, nowMs: number): RefreshPlan {
  const all = loaded.staticKey !== key
  const upcoming = all || loaded.upcomingKey !== key || nowMs - loaded.upcomingAt >= UPCOMING_REFRESH_MS
  return { static: all, upcoming }
}

/**
 * Whether the 30 s timer reads now: only in a visible tab, while no dialog is
 * open, and not during a load, unless that load has hung (STUCK_MS).
 */
export function shouldPoll(state: { visible: boolean, loading: boolean, loadingForMs: number, paused: boolean }): boolean {
  return state.visible && !state.paused && (!state.loading || state.loadingForMs >= STUCK_MS)
}

/** Today's live trips as one value, to notice one that appears or goes away. */
export function liveIdsKey(rows: readonly { id: string, kind: string }[]): string {
  return rows.filter(r => r.kind === 'live').map(r => r.id).sort().join(',')
}

/**
 * The live trips on later days read last, still valid between reads: only
 * those after today that are not among today's trips (a trip moved to today
 * shows once).
 */
export function keptUpcoming<R extends { id: string, service_date: string }>(cached: readonly R[], todayRows: readonly { id: string }[], date: string): R[] {
  const todayIds = new Set(todayRows.map(r => r.id))
  return cached.filter(r => r.service_date > date && !todayIds.has(r.id))
}

/** The ids not read yet, without duplicates or empty values. */
export function missingIds(ids: readonly (string | null | undefined)[], have: { has: (id: string) => boolean }): string[] {
  return [...new Set(ids.filter((id): id is string => !!id && !have.has(id)))]
}
