// When a route's timetable runs out (office#217): after the last day of its
// calendars no bus runs any more, also for timetables entered by hand.
import { addDays, daysInRange } from './calendar'

/** Staff are told this many days ahead. */
export const ENDS_SOON_DAYS = 30
/** Shorter calendars are for an event, not a timetable. */
const TIMETABLE_DAYS = 31

export interface EndingCalendar { id: string, start_date: string, end_date: string, weekdays: number, run_on_national_holidays: boolean, skip_national_holidays: boolean }
export interface TimetableEnd {
  /** The first last day with trips among them. */
  lastDay: string
  routeIds: string[]
  /** What to extend together. */
  calendarIds: string[]
  /** False: one of them is also used by a route that already has its next timetable, so staff decide. */
  canExtend: boolean
  /** One of them looks at national holidays: it can't go beyond the days that are known. */
  needsHolidays: boolean
}

/**
 * Calendars that end within ENDS_SOON_DAYS with nothing after them, with the
 * routes that then have no trips on those days; by last day. A calendar that a
 * later one follows on its route is over on purpose: extending it would bring
 * the old timetable back next to the new one.
 */
export function timetableEnds(
  trips: readonly { pattern_id: string, service_calendar_id: string }[],
  patterns: readonly { id: string, route_id: string, archived_at: string | null }[],
  calendars: readonly EndingCalendar[],
  activeRoutes: ReadonlySet<string>,
  today: string,
): TimetableEnd[] {
  const soon = addDays(today, ENDS_SOON_DAYS)
  const routeOf = new Map(patterns.filter(p => !p.archived_at && activeRoutes.has(p.route_id)).map(p => [p.id, p.route_id]))
  const byId = new Map(calendars.map(c => [c.id, c]))
  const used = new Map<string, Set<EndingCalendar>>()
  for (const trip of trips) {
    const route = routeOf.get(trip.pattern_id)
    const calendar = byId.get(trip.service_calendar_id)
    if (!route || !calendar || calendar.end_date < today) continue
    used.set(route, (used.get(route) ?? new Set()).add(calendar))
  }
  const followed = (c: EndingCalendar, set: ReadonlySet<EndingCalendar>) => [...set].some(o => o.start_date > c.end_date)
  // Trips on the same weekdays go on: an extra timetable for some weeks.
  const goesOn = (c: EndingCalendar, set: ReadonlySet<EndingCalendar>) => [...set].some(o => o.end_date > soon && (o.weekdays & c.weekdays) !== 0)

  const out: (TimetableEnd & { ids: Set<string> })[] = []
  for (const [route, set] of used) {
    const ending = [...set].filter(c => c.end_date <= soon && daysInRange(c.start_date, c.end_date) >= TIMETABLE_DAYS && !followed(c, set) && !goesOn(c, set))
    if (ending.length === 0) continue
    // Routes that share a calendar are extended together: else the rest of a
    // route's timetable would end without another word.
    const mine = { ids: new Set(ending.map(c => c.id)), routeIds: [route] }
    for (let i = out.length - 1; i >= 0; i--) {
      if (![...mine.ids].some(id => out[i]!.ids.has(id))) continue
      const [other] = out.splice(i, 1)
      for (const id of other!.ids) mine.ids.add(id)
      mine.routeIds.unshift(...other!.routeIds)
    }
    const all = [...mine.ids].map(id => byId.get(id)!)
    out.push({
      ...mine,
      lastDay: all.reduce((d, c) => (c.end_date < d ? c.end_date : d), all[0]!.end_date),
      calendarIds: [...mine.ids].sort(),
      canExtend: all.every(c => [...used.values()].every(s => !s.has(c) || !followed(c, s))),
      needsHolidays: all.some(c => c.skip_national_holidays || c.run_on_national_holidays),
    })
  }
  return out.map(({ ids: _, ...end }) => end).sort((a, b) => a.lastDay.localeCompare(b.lastDay))
}

/** The last day the national holidays are known for: the server's list is made for whole years. */
export function holidaysKnownUntil(holidays: readonly { date: string }[]): string | null {
  const last = holidays.reduce((d, h) => (h.date > d ? h.date : d), '')
  return last ? `${last.slice(0, 4)}-12-31` : null
}

/** The same day a year later, but not beyond the known holidays; null when that is no later day. */
export function longerUntil(end: Pick<TimetableEnd, 'lastDay' | 'needsHolidays'>, knownUntil: string | null): string | null {
  // The day after, a year on, and back: the end of February stays the end of February.
  const [y, m, d] = addDays(end.lastDay, 1).split('-') as [string, string, string]
  const year = addDays(`${Number(y) + 1}-${m === '02' && d === '29' ? '03-01' : `${m}-${d}`}`, -1)
  const until = end.needsHolidays && (!knownUntil || knownUntil < year) ? knownUntil : year
  return until && until > end.lastDay ? until : null
}
