// What the Today page reads on each refresh (office#115). Until an engine
// stream for an operator's day replaces the polling (buspilot-org/server#251),
// the page polls, but only what changes during the day:
//
// - every 30 s: today's trip instances (with their stop events) and the
//   vehicles' last positions;
// - every 10 minutes: live trips planned for later days and their stops;
// - once per operator, user and service date: the schedule, which calendars
//   run, vehicles, routes, stops, audiences and pattern stops.
//
// A save on the page, the refresh button and the day change read everything
// again. A hidden tab does not poll; it reads once when it comes back.

export const POLL_MS = 30_000
export const UPCOMING_REFRESH_MS = 10 * 60_000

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

/** Whether the 30 s timer reads now: only in a visible tab, not during a load or while a dialog is open. */
export function shouldPoll(state: { visible: boolean, loading: boolean, paused: boolean }): boolean {
  return state.visible && !state.loading && !state.paused
}

/** The ids not read yet, without duplicates or empty values. */
export function missingIds(ids: readonly (string | null | undefined)[], have: { has: (id: string) => boolean }): string[] {
  return [...new Set(ids.filter((id): id is string => !!id && !have.has(id)))]
}
