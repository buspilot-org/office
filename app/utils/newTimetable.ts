// A new timetable that is being prepared (office#217, server#486, #487): the
// document of a `timetable_draft` and what the server's preview says about it.
// The server decides what changes; this only reads times and days, by the
// same rules, to show them.
import type { HolidayLike } from './calendar'
import { addDays, weekdayIndex } from './calendar'
import type { Json } from '~/types/database.types'

export interface DocStop {
  key: string
  name: unknown
  /** An existing stop. Without it the only one of the same name, or a new one. */
  stop_id?: string | null
  lat?: number | null
  lng?: number | null
  /** A new stop, whatever its name. */
  new?: boolean | null
}
export interface DocRoute { key: string, name: unknown, route_id?: string | null }
export interface DocDates { from: string, to: string, reason?: string }
export interface DocDay {
  key: string
  name: string
  weekdays?: number | null
  holidays: 'skip' | 'weekday' | 'also'
  extra?: DocDates[] | null
  closed?: DocDates[] | null
}
/** [stop, time] or [stop, arrival, departure] */
export type DocStopTime = [string, string, string?]
export interface DocTrip { route: string, days: string, direction?: 0 | 1 | null, headsign?: unknown, stops: DocStopTime[] }
export interface TimetableDoc { version: number, stops: DocStop[], routes: DocRoute[], days: DocDay[], trips: DocTrip[] }

export interface TimetableCheck {
  level: 'must_fix' | 'question' | 'hint'
  code: string
  id: string
  answered?: boolean
  [more: string]: unknown
}
export interface EndingTrip { trip_id: string, route_id: string, pattern_id: string, start_time: number, headsign: unknown }
export interface TripPair { trip_id: string, trip: number, minutes: number | null }
export interface LostTrip { weekly_shift_id: string | null, planned_shift_id: string | null, service_date: string | null, route_id: string | null, start_time: number | null }
/** preview_timetable_draft(). While something must be fixed: only checks and can_apply. */
export interface TimetablePreview {
  checks: TimetableCheck[]
  can_apply: boolean
  fingerprint?: string
  takes_back?: string[]
  routes?: { key: string, route_id: string | null, new: number, unchanged: number, ending: number }[]
  trips?: { trip: number, trip_id: string | null }[]
  ending?: EndingTrip[]
  pairs?: TripPair[]
  shifts?: {
    by_hand: { planned_shift_id: string, service_date: string, trip_id: string, trip: number | null }[]
    without_replacement: { weekly_shift_id: string, trip_id: string }[]
    lost: LostTrip[]
  }
  /** Stops of the document → the existing stop each one means. */
  stops?: Record<string, string>
}
export type ReadyPreview = TimetablePreview & Required<Omit<TimetablePreview, 'checks' | 'can_apply'>>

export const isReady = (p: TimetablePreview | null): p is ReadyPreview => !!p?.fingerprint

/** Take back works until two days before the first day. */
export const lastTakeBackDay = (validFrom: string) => addDays(validFrom, -2)
/** The published file carries upcoming trips this many days ahead (server#44). */
export const FEED_DAYS_AHEAD = 90

const DAY = 86_400
const EVENING = 18 * 3600
const EARLY = 6 * 3600

/** "8:30", "08:30:15", "24:10", also in full width; null when it is no time (server: timetable_time). */
export function documentTime(value: string | undefined): number | null {
  const m = /^([0-3]?\d|4[0-7]):([0-5]\d)(?::([0-5]\d))?$/.exec((value ?? '').normalize('NFKC').trim())
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0) : null
}

export interface StopTime { stop: string, arrival: number | null, departure: number | null }

/**
 * A trip's times in seconds of its service day: an early time after a late one
 * is the next day, unless "24:10" says so itself (server: timetable_stop_times).
 */
export function tripTimes(trip: DocTrip): StopTime[] {
  let nights = 0
  let dayBefore = 0
  let previous: number | null = null
  return trip.stops.map(([stop, a, d], i) => {
    const arrival = documentTime(a)
    const departure = documentTime(d ?? a)
    if (i === 0 && arrival !== null) nights = Math.floor(arrival / DAY)
    if (arrival !== null && previous !== null && arrival % DAY < EARLY && previous % DAY >= EVENING) nights++
    const nightAtStop = arrival !== null && departure !== null && departure % DAY < EARLY && arrival % DAY >= EVENING
    const on = (t: number | null, n: number) => (t === null ? null : t % DAY + DAY * Math.max(n, dayBefore, Math.floor((arrival ?? 0) / DAY), Math.floor(t / DAY)))
    const out = { stop, arrival: on(arrival, nights), departure: on(departure, nights + (nightAtStop ? 1 : 0)) }
    if (nightAtStop) nights++
    dayBefore = Math.max(dayBefore, Math.floor(Math.max(arrival ?? 0, departure ?? 0) / DAY))
    previous = departure
    return out
  })
}

const within = (date: string, ranges: readonly DocDates[] | null | undefined) => (ranges ?? []).some(r => date >= r.from && date <= r.to)

/** Whether a kind of day runs on a date: extra days, closed days, national holidays, weekdays, in this order (server: timetable_day_runs). */
export function dayRuns(day: DocDay, date: string, holidays: readonly Pick<HolidayLike, 'date'>[]): boolean {
  if (within(date, day.extra)) return true
  if (within(date, day.closed)) return false
  if (day.holidays !== 'weekday' && holidays.some(h => h.date === date)) return day.holidays === 'also'
  return ((day.weekdays ?? 0) & (1 << weekdayIndex(date))) !== 0
}

export interface TimetableColumn { trip: number, headsign: unknown, times: StopTime[] }
/** Trips with the same stops: one row per stop, one column per trip. */
export interface TimetableGrid { key: string, stops: string[], columns: TimetableColumn[] }

/** The finished timetable of a route on a day, by direction and stops. */
export function timetableOn(doc: TimetableDoc, routeKey: string, date: string, holidays: readonly Pick<HolidayLike, 'date'>[]): TimetableGrid[] {
  const running = new Set(doc.days.filter(d => dayRuns(d, date, holidays)).map(d => d.key))
  const grids = new Map<string, TimetableGrid>()
  doc.trips.forEach((trip, i) => {
    if (trip.route !== routeKey || !running.has(trip.days)) return
    const stops = trip.stops.map(s => s[0])
    const key = JSON.stringify([trip.direction ?? null, stops])
    let grid = grids.get(key)
    if (!grid) grids.set(key, grid = { key, stops, columns: [] })
    grid.columns.push({ trip: i, headsign: trip.headsign ?? null, times: tripTimes(trip) })
  })
  const start = (c: TimetableColumn) => c.times[0]?.departure ?? 0
  for (const g of grids.values()) g.columns.sort((a, b) => start(a) - start(b))
  return [...grids.values()]
}

export interface RouteChanges {
  key: string
  routeId: string | null
  name: unknown
  /** Trips that end and have a new one that takes over. */
  changed: { ending: EndingTrip, pair: TripPair }[]
  /** Trips that end with nothing in their place. */
  gone: EndingTrip[]
  /** New trips that take over from none. */
  added: number[]
  unchanged: number[]
  /** All its trips in the document, by start. */
  trips: number[]
}

/** What changes on each route. */
export function routeChanges(doc: TimetableDoc, preview: ReadyPreview): RouteChanges[] {
  const pairOf = new Map(preview.pairs.map(p => [p.trip_id, p]))
  const targets = new Set(preview.pairs.map(p => p.trip))
  const starts = doc.trips.map(t => documentTime(t.stops[0]?.[1]) ?? 0)
  const byStart = (a: number, b: number) => starts[a]! - starts[b]! || a - b
  return doc.routes.map((r) => {
    const mine = preview.trips.filter(x => doc.trips[x.trip]?.route === r.key)
    const id = preview.routes.find(x => x.key === r.key)?.route_id?.toLowerCase() ?? null
    const ending = id ? preview.ending.filter(e => e.route_id === id) : []
    return {
      key: r.key,
      routeId: id,
      name: r.name,
      changed: ending.flatMap(e => (pairOf.has(e.trip_id) ? [{ ending: e, pair: pairOf.get(e.trip_id)! }] : [])),
      gone: ending.filter(e => !pairOf.has(e.trip_id)),
      added: mine.filter(x => !x.trip_id && !targets.has(x.trip)).map(x => x.trip).sort(byStart),
      unchanged: mine.filter(x => x.trip_id).map(x => x.trip).sort(byStart),
      trips: mine.map(x => x.trip).sort(byStart),
    }
  }).filter(r => r.trips.length + r.changed.length + r.gone.length > 0)
}

/** A route's pattern as far as its line matters. */
export interface LinePattern { route_id: string, shape_id: string | null, stops: string[] }

/**
 * Routes with new trips whose bus can't be shown yet, because no pattern with
 * the same stops has a line (server#488): "apply" takes such a line over.
 */
export function routesWithoutLine(doc: TimetableDoc, preview: ReadyPreview, patterns: readonly LinePattern[]): DocRoute[] {
  const lines = new Set(patterns.filter(p => p.shape_id).map(p => JSON.stringify([p.route_id, p.stops])))
  const missing = new Set<string>()
  for (const { trip, trip_id } of preview.trips) {
    const t = doc.trips[trip]
    if (trip_id || !t || missing.has(t.route)) continue
    const routeId = preview.routes.find(r => r.key === t.route)?.route_id?.toLowerCase() ?? null
    const stops = t.stops.map(s => preview.stops[s[0]] ?? null)
    if (!routeId || stops.includes(null) || !lines.has(JSON.stringify([routeId, stops]))) missing.add(t.route)
  }
  return doc.routes.filter(r => missing.has(r.key))
}

/** Points that concern dates, the plan or the operator as a whole, each with its own sentence; all others are places in the timetable. */
const GENERAL = ['no_dates', 'date_too_early', 'until_beyond_holidays', 'plan_without_timetables', 'running_route_not_yet', 'no_trips', 'route_gone', 'days_empty', 'too_many', 'waiting_timetable'] as const
export type GeneralPoint = TimetableCheck & { code: typeof GENERAL[number] }

/** What stands in the way of using it: points with a sentence of their own. Places in the timetable: placesToCheck (utils/timetableAnswers). */
/** Without "no running day" for days nobody has said yet: that question covers it. */
export function relevantChecks(checks: readonly TimetableCheck[]): TimetableCheck[] {
  const unsaid = new Set(checks.filter(c => c.code === 'days_unknown' && !c.answered).map(c => c.days))
  return checks.filter(c => c.code !== 'days_empty' || !unsaid.has(c.days))
}

export function openPoints(checks: readonly TimetableCheck[]): { general: GeneralPoint[] } {
  const open = checks.filter(c => c.level === 'must_fix' || (c.level === 'question' && !c.answered))
  const general = open.filter((c): c is GeneralPoint => (GENERAL as readonly string[]).includes(c.code))
  return { general }
}

/** The reason in a refusal of the server (hint `timetable:<reason>`), or null. */
export function timetableRefusal(err: unknown): string | null {
  const hint = err && typeof err === 'object' && 'hint' in err ? (err as { hint: unknown }).hint : null
  return typeof hint === 'string' ? /^timetable:([a-z_]+)$/.exec(hint)?.[1] ?? null : null
}

/** The answers with the new trip that takes over from an ending one; null: none does. */
export function withPair(answers: Json | null, tripId: string, trip: number | null): Record<string, Json> {
  return { ...(answers && typeof answers === 'object' && !Array.isArray(answers) ? answers as Record<string, Json> : {}), [`pair:${tripId}`]: trip }
}
