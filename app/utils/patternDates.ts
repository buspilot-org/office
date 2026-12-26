// Route patterns with dates (office#234, server#485): an old and a new
// timetable of a route stand side by side. valid_from is the first day a
// pattern is used, null: always. valid_until is null for no end, else at
// least one day after its last trips' day, for trips past midnight: on that
// day the pattern counts as over, as in the rider and crew apps.
import { addDays } from './calendar'

export interface PatternDates {
  archived_at?: string | null
  valid_from?: string | null
  valid_until?: string | null
}
/** now: used today; later: from another day on; over: its last day has passed; archived: staff took it out of use. */
export type PatternUse = 'now' | 'later' | 'over' | 'archived'

export function patternUse(p: PatternDates, today: string): PatternUse {
  if (p.archived_at) return 'archived'
  if (p.valid_until && p.valid_until <= today) return 'over'
  return p.valid_from && p.valid_from > today ? 'later' : 'now'
}

/** Used today or later on: neither archived nor over. */
export function inUse(p: PatternDates, today: string): boolean {
  const use = patternUse(p, today)
  return use === 'now' || use === 'later'
}

/** The last day with trips; null: no end. */
export function lastDay(p: PatternDates): string | null {
  return p.valid_until ? addDays(p.valid_until, -1) : null
}

const ORDER: PatternUse[] = ['now', 'later', 'over', 'archived']
/** Today's first, then upcoming ones by first day, ended ones (the latest first) and archived ones; else as they come. */
export function byUse<P extends PatternDates>(patterns: readonly P[], today: string): P[] {
  return patterns.map((p, i) => ({ p, i, use: patternUse(p, today) })).sort((a, b) => {
    const parts = ORDER.indexOf(a.use) - ORDER.indexOf(b.use)
    if (parts !== 0) return parts
    const days = a.use === 'later'
      ? a.p.valid_from!.localeCompare(b.p.valid_from!)
      : a.use === 'over' ? b.p.valid_until!.localeCompare(a.p.valid_until!) : 0
    return days || a.i - b.i
  }).map(x => x.p)
}

export interface CalendarDays {
  start_date: string
  end_date: string
  calendar_exception?: readonly { type: string, start_date: string, end_date: string }[]
}
/**
 * What a trip on this calendar does to its pattern's days: the server makes
 * them cover the trip's (widen_pattern_dates). Null: nothing changes.
 */
export function widenedDays(p: PatternDates, calendar: CalendarDays): { first: string | null, last: string | null } | null {
  const added = (calendar.calendar_exception ?? []).filter(e => e.type === 'added')
  const start = added.reduce((d, e) => (e.start_date < d ? e.start_date : d), calendar.start_date)
  const end = added.reduce((d, e) => (e.end_date > d ? e.end_date : d), calendar.end_date)
  const until = lastDay(p)
  const first = p.valid_from && start < p.valid_from ? start : null
  const last = until && end > until ? end : null
  return first || last ? { first, last } : null
}

export interface TripDays { use: 'now' | 'later' | 'over', from: string | null, until: string | null }
/** A last day this close is said. */
const SAY_UNTIL_DAYS = 30
/** When a trip runs, by its calendar: `from` for one that has not begun, `until` for one that is over or soon will be. */
export function tripDays(calendar: (CalendarDays & { weekdays?: number, run_on_national_holidays?: boolean }) | undefined, today: string): TripDays {
  if (!calendar) return { use: 'now', from: null, until: null }
  const added = (calendar.calendar_exception ?? []).filter(e => e.type === 'added')
  // No day at all: a new timetable ended it before it began.
  if (calendar.weekdays === 0 && !calendar.run_on_national_holidays && added.length === 0) return { use: 'over', from: null, until: null }
  const first = added.reduce((d, e) => (e.start_date < d ? e.start_date : d), calendar.start_date)
  const last = added.reduce((d, e) => (e.end_date > d ? e.end_date : d), calendar.end_date)
  if (last < today) return { use: 'over', from: null, until: last }
  if (first > today) return { use: 'later', from: first, until: null }
  return { use: 'now', from: null, until: last <= addDays(today, SAY_UNTIL_DAYS) ? last : null }
}
