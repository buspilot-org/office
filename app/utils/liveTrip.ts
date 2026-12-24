// Live (one-off) trips: their kinds, planned stops, audiences and checks.

import { addDays, daysInRange } from './calendar'
import { dateInTimeZone, formatClock, formatTimeOfDay, parseTimeOfDay, zonedInstant } from './time'

export interface PlannedStop {
  stop_sequence: number
  stop_id: string
  planned_arrival: string | null
  planned_departure: string | null
  /** One of the last stops, served in any order (server#120). Missing: a server without it. */
  any_order?: boolean
}

/** A row of the edit form: `origin` is the stop_sequence it was loaded with, null for a new row. */
export interface PlannedStopForm {
  origin: number | null
  stop_id: string
  planned_arrival: string | null
  planned_departure: string | null
}

export interface StopPlan {
  /** The form's stops in order, each with the stop_sequence to save it at (the full list for save_live_trip). */
  stops: PlannedStop[]
  /** Saved sequences the save removes: stops removed, moved or given another stop. */
  remove: number[]
}

/** Gap between sequences of new trips, so stops can be inserted later without renumbering. */
export const SEQUENCE_STEP = 10

/**
 * The stop_sequence of each row of the form, so that saving the list
 * (save_live_trip matches planned stops by sequence) changes as few stops as
 * possible. A row keeps its stop_sequence (and the riders who follow it) when
 * its stop is unchanged and it stays in order; the server then only updates
 * its times. Rows that moved or got another stop get a free sequence between
 * their neighbours, so the server deletes the old row and inserts a new one
 * (a planned stop cannot change position, and a follower must not end up at
 * another stop).
 */
export function planStops(existing: readonly PlannedStop[], desired: readonly PlannedStopForm[]): StopPlan {
  const bySeq = new Map(existing.map(s => [s.stop_sequence, s]))

  // Keep the most rows with an unchanged stop whose sequences still
  // increase in the new order (longest increasing subsequence), so moving
  // one stop re-creates only that stop ("A B C D" → "D A B C" keeps A, B, C).
  const candidate: (number | null)[] = desired.map((row) => {
    const old = row.origin !== null ? bySeq.get(row.origin) : undefined
    return old && old.stop_id === row.stop_id ? old.stop_sequence : null
  })
  // A saved row listed twice can be kept only once.
  const seen = new Set<number>()
  candidate.forEach((seq, idx) => {
    if (seq === null) return
    if (seen.has(seq)) candidate[idx] = null
    else seen.add(seq)
  })
  const kept: (number | null)[] = desired.map(() => null)
  for (const idx of longestIncreasing(candidate)) kept[idx] = candidate[idx]!

  // New rows need free sequences between the kept ones around them. No
  // sequence of the saved plan is reused in the same save (also not one
  // deleted now), so a rider's app with the plan it just loaded cannot mix up
  // two stops. (The server keeps no history, so a sequence deleted in an
  // earlier save can come back.) When a run does not fit, the next kept row
  // joins the run (it is re-created).
  const used = new Set(existing.map(s => s.stop_sequence))
  const maxUsed = Math.max(0, ...used)
  const seqs: (number | null)[] = [...kept]
  let i = 0
  while (i < seqs.length) {
    if (seqs[i] !== null) {
      i++
      continue
    }
    // stop_sequence may be 0, so the bound below the first row is -1.
    const before = i > 0 ? seqs[i - 1]! : -1
    let end = i
    while (end < seqs.length && seqs[end] === null) end++
    const after = end < seqs.length ? seqs[end]! : null
    const count = end - i
    if (after === null) {
      const base = Math.max(before, maxUsed)
      for (let k = 0; k < count; k++) seqs[i + k] = base + SEQUENCE_STEP * (k + 1)
    }
    else {
      const free: number[] = []
      for (let s = before + 1; s < after; s++) if (!used.has(s)) free.push(s)
      if (free.length < count) {
        seqs[end] = null
        kept[end] = null
        continue
      }
      // Spread the run evenly over the free sequences.
      const step = free.length / count
      for (let k = 0; k < count; k++) seqs[i + k] = free[Math.floor(k * step + (step - 1) / 2)]!
    }
    i = end
  }

  const keptSet = new Set(kept.filter((s): s is number => s !== null))
  return {
    stops: desired.map((row, idx) => ({ stop_sequence: seqs[idx]!, stop_id: row.stop_id, planned_arrival: row.planned_arrival, planned_departure: row.planned_departure })),
    remove: existing.map(s => s.stop_sequence).filter(seq => !keptSet.has(seq)),
  }
}

/** Indexes of a longest strictly increasing subsequence of the non-null values. */
export function longestIncreasing(values: readonly (number | null)[]): number[] {
  const n = values.length
  const length: number[] = Array.from({ length: n }, () => 0)
  const previous: number[] = Array.from({ length: n }, () => -1)
  let best = -1
  for (let i = 0; i < n; i++) {
    const v = values[i]
    if (v === null || v === undefined) continue
    length[i] = 1
    for (let j = 0; j < i; j++) {
      const w = values[j]
      if (w !== null && w !== undefined && w < v && length[j]! + 1 > length[i]!) {
        length[i] = length[j]! + 1
        previous[i] = j
      }
    }
    if (best < 0 || length[i]! > length[best]!) best = i
  }
  const out: number[] = []
  for (let i = best; i >= 0; i = previous[i]!) out.unshift(i)
  return out
}

/**
 * Where the stops in any order begin (server#120): the index of the first
 * one, or the number of rows without such stops. As the engine reads the
 * marks: only those at the end count, at least two, and never the first stop.
 */
export function anyOrderStart(rows: readonly { any_order?: boolean }[]): number {
  let start = rows.length
  while (start > 1 && rows[start - 1]!.any_order) start--
  return rows.length - start >= 2 ? start : rows.length
}

/** The time a list of planned stops ends: the last stop's, or the latest of the stops in any order. */
function lastPlannedTime(rows: readonly { planned_arrival: string | null, planned_departure: string | null, any_order?: boolean }[]): string | null {
  const last = rows.slice(Math.min(anyOrderStart(rows), rows.length - 1))
  return last
    .flatMap(r => r.planned_arrival ?? r.planned_departure ?? [])
    .reduce<string | null>((a, b) => (a === null || new Date(b).getTime() > new Date(a).getTime() ? b : a), null)
}

/**
 * How staff plan a live trip (office#18): along a route's pattern, with
 * planned stops, or only from a start to a destination (also saved as
 * planned stops, two of them).
 */
export type LiveTripKind = 'route' | 'stops' | 'ends'

/** The kind a saved trip opens as. Rows as in the form (times "HH:MM" or empty). */
export function savedKind(patternId: string | null, rows: readonly { arrival: string, departure: string }[]): LiveTripKind {
  if (patternId) return 'route'
  const [first, last] = rows
  return rows.length === 2 && first!.departure && !first!.arrival && !last!.departure ? 'ends' : 'stops'
}

/**
 * Whether times are missing that riders need: a trip they see says when it
 * leaves and about when it arrives. Along a route the stops' times come from
 * the bus itself, so only the start is needed. A trip for staff only needs none.
 */
export function riderTimesMissing(
  kind: LiveTripKind,
  shared: boolean,
  start: string | null | undefined,
  rows: readonly { planned_arrival: string | null, planned_departure: string | null, any_order?: boolean }[],
): boolean {
  if (!shared) return false
  if (kind === 'route') return !start
  return rows.length < 2 || !(rows[0]!.planned_arrival ?? rows[0]!.planned_departure) || !lastPlannedTime(rows)
}

/**
 * Whether these rows fit "start and destination only" without losing
 * anything: at most two stops, none reached yet, and no second time at either.
 */
export function fitsEnds(rows: readonly { stopId: string | null, arrival: string, departure: string, locked: boolean }[]): boolean {
  const used = rows.length > 2 ? rows.filter(r => r.stopId) : rows
  return used.length <= 2 && !used.some(r => r.locked || (r.arrival && r.departure))
}

/** A trip along a route is shown to the end of its day, and at least this long after its start. */
export const ROUTE_TRIP_VISIBLE_MS = 6 * 60 * 60 * 1000

/** The name of the way back: "… (return)" in each language, within `max` characters. */
export function returnTitle(title: Record<string, string>, max: number): Record<string, string> {
  return Object.fromEntries(Object.entries(title).map(([lang, name]) => {
    const suffix = lang === 'ja' ? '（帰り）' : ' (return)'
    // A copied way back already says so. By character, so no emoji is cut in half.
    if (name.endsWith(suffix)) return [lang, name]
    return [lang, `${[...name].slice(0, max - suffix.length).join('')}${suffix}`]
  }))
}

/** The stops of the way back: the same places in reverse, with a time at the first and the last. */
export function returnStops(rows: readonly { stop_id: string }[], departure: string, arrival: string | null): PlannedStop[] {
  return [...rows].reverse().map((row, i, all) => ({
    stop_sequence: SEQUENCE_STEP * (i + 1),
    stop_id: row.stop_id,
    planned_arrival: i > 0 && i === all.length - 1 ? arrival : null,
    planned_departure: i === 0 ? departure : null,
  }))
}

export type ReturnError = 'invalid_time' | 'return_before_arrival' | 'arrival_before_departure'

/** Checks the way back's times (as read by plannedInstant) against the way there, by field. */
export function returnTimeErrors(departure: string | null | undefined, arrival: string | null | undefined, outboundEnd: string | null): { departure: ReturnError | null, arrival: ReturnError | null } {
  return {
    departure: departure === undefined ? 'invalid_time' : departure && outboundEnd && departure < outboundEnd ? 'return_before_arrival' : null,
    arrival: arrival === undefined ? 'invalid_time' : departure && arrival && arrival < departure ? 'arrival_before_departure' : null,
  }
}

export type StopTimeError = 'departure_before_arrival' | 'before_previous_stop' | 'invalid_time'

/**
 * Checks the times of planned stops in order: departure not before arrival
 * (schema check), and no stop before the previous one; stops in any order
 * only not before the last stop in order. Times are ISO timestamps;
 * `invalid` marks rows whose input could not be read.
 */
export function stopTimeErrors(rows: readonly { planned_arrival: string | null, planned_departure: string | null, invalid?: boolean, any_order?: boolean }[]): (StopTimeError | null)[] {
  let previous: number | null = null
  const open = anyOrderStart(rows)
  return rows.map((row, i) => {
    if (row.invalid) return 'invalid_time'
    const arr = row.planned_arrival ? new Date(row.planned_arrival).getTime() : null
    const dep = row.planned_departure ? new Date(row.planned_departure).getTime() : null
    let error: StopTimeError | null = null
    if (arr !== null && dep !== null && dep < arr) error = 'departure_before_arrival'
    else if (previous !== null && (arr ?? dep) !== null && (arr ?? dep)! < previous) error = 'before_previous_stop'
    if (i < open) previous = dep ?? arr ?? previous
    return error
  })
}

/**
 * Whether an audience of a live trip gets the map: a route with visibility
 * invited_eta never shows the map to riders (the server caps it the same
 * way), so the choice is capped at arrival times there.
 */
export function effectiveMapPermission(canSeeMap: boolean, routeVisibility: string | null): boolean {
  return canSeeMap && routeVisibility !== 'invited_eta'
}

/**
 * Delay of a live trip in whole minutes at the next planned stop with an ETA:
 * ETA minus planned arrival (or departure). Among stops in any order nobody
 * is late before the latest of their times. Null without ETA or plan.
 */
export function liveDelayMinutes(
  stopEvents: readonly { stop_sequence: number, state: string, eta: string | null }[],
  plannedStops: readonly Pick<PlannedStop, 'stop_sequence' | 'planned_arrival' | 'planned_departure' | 'any_order'>[],
): number | null {
  const next = [...stopEvents]
    .sort((a, b) => a.stop_sequence - b.stop_sequence)
    .find(e => (e.state === 'upcoming' || e.state === 'approaching') && e.eta)
  if (!next?.eta) return null
  const index = plannedStops.findIndex(p => p.stop_sequence === next.stop_sequence)
  const plan = plannedStops[index]
  const planned = index >= anyOrderStart(plannedStops) ? lastPlannedTime(plannedStops) : plan?.planned_arrival ?? plan?.planned_departure
  if (!planned) return null
  return Math.round((new Date(next.eta).getTime() - new Date(planned).getTime()) / 60_000)
}

/**
 * A planned time as typed ("10:30", "10:30:15", "25:10" for after midnight)
 * on the trip's service date in the operator's time zone, as an ISO
 * timestamp. Empty input is null; unreadable input is undefined.
 */
export function plannedInstant(input: string, serviceDate: string, timeZone: string): string | null | undefined {
  // Full-width digits and colon (Japanese input) read as ASCII.
  const text = input.normalize('NFKC').trim()
  // No date chosen yet: no instant either.
  if (!text || !serviceDate) return null
  const m = /^(\d{1,2}:\d{2})(?::(\d{2}))?$/.exec(text)
  const seconds = m ? parseTimeOfDay(m[1]!) : null
  if (seconds === null || (m![2] !== undefined && Number(m![2]) > 59)) return undefined
  return zonedInstant(serviceDate, seconds + Number(m![2] ?? 0), timeZone).toISOString()
}

/**
 * The form value of a planned time: "HH:MM" from the service date's midnight
 * ("25:10" the next day), with ":SS" only when the time has seconds, so
 * saving unchanged times writes nothing.
 */
export function plannedInput(iso: string | null, serviceDate: string, timeZone: string): string {
  if (!iso) return ''
  // Wall-clock time on the instant's local date, plus whole days after the
  // service date (as plannedInstant reads it, also on DST change days).
  const instant = new Date(iso)
  const days = daysInRange(serviceDate, dateInTimeZone(instant, timeZone)) - 1
  if (days < 0) return ''
  const [h, m] = formatClock(instant, timeZone).split(':').map(Number) as [number, number]
  const seconds = instant.getUTCSeconds()
  const hhmm = formatTimeOfDay(days * 86_400 + h * 3600 + m * 60)
  return seconds ? `${hhmm}:${String(seconds).padStart(2, '0')}` : hhmm
}

/**
 * What the Today page's live trip row shows (office#16). A live trip with a
 * pattern follows its route: its stops are the pattern's stops, and the
 * row shows its planned start (else from when it may start), then when it
 * actually started (and ended) and the ETA of the next stop. A trip with planned stops shows its first and
 * last planned time. Times are "HH:MM" from the service date ("25:10" after
 * midnight); null where there is nothing to show yet.
 */
export type LiveRowSummary =
  | { followsRoute: true, stops: number, planned: string | null, earliest: string | null, started: string | null, ended: string | null, next: string | null }
  | { followsRoute: false, stops: number, from: string | null, to: string | null }

export function liveRowSummary(
  inst: {
    pattern_id: string | null
    service_date: string
    status: string
    not_before: string | null
    planned_start: string | null
    started_at: string | null
    ended_at: string | null
    stop_events: readonly { stop_sequence: number, state: string, eta: string | null }[]
  },
  plannedStops: readonly Pick<PlannedStop, 'planned_arrival' | 'planned_departure' | 'any_order'>[],
  patternStopCount: number,
  timeZone: string,
): LiveRowSummary {
  // Whole minutes: started_at and ETAs carry seconds.
  // An instant before the service date (a trip started just before
  // midnight) has no time on it; show the wall-clock time then.
  const clock = (iso: string | null | undefined) =>
    (iso ? (plannedInput(iso, inst.service_date, timeZone) || formatClock(iso, timeZone)).replace(/^(\d+:\d{2}):\d{2}$/, '$1') : null)
  if (inst.pattern_id) {
    const next = inst.status === 'active'
      ? [...inst.stop_events]
          .sort((a, b) => a.stop_sequence - b.stop_sequence)
          .find(e => (e.state === 'upcoming' || e.state === 'approaching') && e.eta)
      : undefined
    return {
      followsRoute: true,
      stops: patternStopCount,
      planned: clock(inst.planned_start),
      earliest: clock(inst.not_before),
      started: clock(inst.started_at),
      ended: clock(inst.ended_at),
      next: clock(next?.eta),
    }
  }
  const first = plannedStops[0]
  return {
    followsRoute: false,
    stops: plannedStops.length,
    from: clock(first?.planned_arrival ?? first?.planned_departure),
    to: clock(lastPlannedTime(plannedStops)),
  }
}

/**
 * When a live trip ends, as save_live_trip judges the earliest start
 * (server#121): the arrival (else departure) of its last planned stop (of
 * stops in any order the latest), or without one the end of its service day; never after visible_until.
 */
export function liveTripEnd(
  rows: readonly { planned_arrival: string | null, planned_departure: string | null, any_order?: boolean }[],
  serviceDate: string,
  timeZone: string,
  visibleUntil: string | null,
): string | null {
  if (!serviceDate) return null
  const end = lastPlannedTime(rows) ?? zonedInstant(addDays(serviceDate, 1), 0, timeZone).toISOString()
  if (visibleUntil && new Date(visibleUntil).getTime() < new Date(end).getTime()) return visibleUntil
  return end
}

export type NotBeforeError = 'invalid_time' | 'not_before_after_end'

/** Checks the earliest start (as read by plannedInstant) against the trip's end. */
export function notBeforeError(notBefore: string | null | undefined, end: string | null): NotBeforeError | null {
  if (notBefore === undefined) return 'invalid_time'
  if (notBefore && end && new Date(notBefore).getTime() > new Date(end).getTime()) return 'not_before_after_end'
  return null
}

/**
 * Checks the departure time of a trip along a route (as read by
 * plannedInstant). The server takes only a time on the service date itself:
 * a trip after midnight belongs to the next day.
 */
export function plannedStartError(start: string | null | undefined, serviceDate: string, timeZone: string): 'invalid_time' | 'start_other_day' | null {
  if (start === undefined) return 'invalid_time'
  return start && dateInTimeZone(new Date(start), timeZone) !== serviceDate ? 'start_other_day' : null
}

/**
 * The p_not_before or p_planned_start argument of save_live_trip: the time,
 * '-infinity' to remove a saved one that the form showed (`shown`), or
 * undefined (null: keep) otherwise, also for a saved value the form cannot
 * show (before the service date).
 */
export function timeParam(time: string | null, saved: string | null | undefined, shown: boolean): string | undefined {
  if (time) return time
  return saved && shown ? '-infinity' : undefined
}

/** A save_live_trip refusal staff can act on, as a key under `live.errors`; null: show it as it is. */
export function liveTripSaveError(err: unknown): 'not_before_refused' | 'route_not_ready' | 'any_order_reached' | null {
  if (!err || typeof err !== 'object') return null
  const { code, message } = err as { code?: unknown, message?: unknown }
  if (typeof message !== 'string') return null
  if (code === '22023' && /earliest start is after the end of the trip/.test(message)) return 'not_before_refused'
  // The bus came to one of these stops while the form was open.
  if (code === '23514' && /already reached one of the stops in any order/.test(message)) return 'any_order_reached'
  // Changed meanwhile: archived, switched off, or without its line or stops.
  if (/^(pattern archived|the pattern needs at least two stops|the pattern has no shape|the route of the pattern is not active)$/.test(message)) return 'route_not_ready'
  return null
}
