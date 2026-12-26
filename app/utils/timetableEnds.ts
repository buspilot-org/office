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
  /** What ends, and would be extended together. */
  calendarIds: string[]
  /** False: trips go on after that day, or others end on another one. */
  whole: boolean
  /** False: extending could bring back or prolong trips nobody asked for, so staff decide on the schedule page. */
  canExtend: boolean
  /** One of them looks at national holidays: it can't go beyond the days that are known. */
  needsHolidays: boolean
}

const isTimetable = (c: EndingCalendar) => daysInRange(c.start_date, c.end_date) >= TIMETABLE_DAYS
const sameWeekday = (a: EndingCalendar, b: EndingCalendar) => (a.weekdays & b.weekdays) !== 0
/** Another timetable comes after it on the route: it is over on purpose. */
const followed = (c: EndingCalendar, set: ReadonlySet<EndingCalendar>) => [...set].some(o => isTimetable(o) && o.start_date > c.end_date)
/** Both run on the same days: one of them may be an extra timetable for some weeks. */
const sideBySide = (a: EndingCalendar, b: EndingCalendar) => a !== b && sameWeekday(a, b) && a.start_date <= b.end_date && b.start_date <= a.end_date

/**
 * Calendars that end within ENDS_SOON_DAYS with nothing after them, with the
 * routes that then miss trips; by last day. `endedOnPurpose` are calendars a
 * new timetable has ended; patterns with a last day were ended the same way.
 */
export function timetableEnds(
  trips: readonly { pattern_id: string, service_calendar_id: string }[],
  patterns: readonly { id: string, route_id: string, archived_at: string | null, valid_until: string | null }[],
  calendars: readonly EndingCalendar[],
  activeRoutes: ReadonlySet<string>,
  today: string,
  endedOnPurpose: ReadonlySet<string> = new Set(),
): TimetableEnd[] {
  const soon = addDays(today, ENDS_SOON_DAYS)
  const patternById = new Map(patterns.map(p => [p.id, p]))
  const byId = new Map(calendars.map(c => [c.id, c]))
  const used = new Map<string, Set<EndingCalendar>>()
  // Calendars with trips that must not run longer: of a pattern that was
  // ended, or on a route that is switched off.
  const notLonger = new Set<EndingCalendar>()
  for (const trip of trips) {
    const pattern = patternById.get(trip.pattern_id)
    const calendar = byId.get(trip.service_calendar_id)
    if (!calendar || calendar.end_date < today) continue
    if (!pattern || pattern.archived_at || pattern.valid_until || !activeRoutes.has(pattern.route_id)) {
      notLonger.add(calendar)
      continue
    }
    used.set(pattern.route_id, (used.get(pattern.route_id) ?? new Set()).add(calendar))
  }
  // Trips on the same weekdays go on: an extra timetable for some weeks.
  const goesOn = (c: EndingCalendar, set: ReadonlySet<EndingCalendar>) => [...set].some(o => isTimetable(o) && o.start_date <= c.end_date && o.end_date > soon && sameWeekday(o, c))

  const out: { ids: Set<string>, routeIds: string[] }[] = []
  for (const [route, set] of used) {
    const ending = [...set].filter(c => c.end_date <= soon && isTimetable(c) && !endedOnPurpose.has(c.id) && !followed(c, set) && !goesOn(c, set))
    if (ending.length === 0) continue
    // Routes that share a calendar are one entry: else the rest of a route's
    // timetable would end without another word.
    const mine = { ids: new Set(ending.map(c => c.id)), routeIds: [route] }
    for (let i = out.length - 1; i >= 0; i--) {
      if (![...mine.ids].some(id => out[i]!.ids.has(id))) continue
      const [other] = out.splice(i, 1)
      for (const id of other!.ids) mine.ids.add(id)
      mine.routeIds.unshift(...other!.routeIds)
    }
    out.push(mine)
  }
  return out.map(({ ids, routeIds }): TimetableEnd => {
    const all = [...ids].map(id => byId.get(id)!)
    const lastDay = all.reduce((d, c) => (c.end_date < d ? c.end_date : d), all[0]!.end_date)
    return {
      lastDay,
      routeIds,
      calendarIds: [...ids].sort(),
      whole: routeIds.every(r => [...used.get(r)!].every(c => c.end_date <= lastDay)),
      canExtend: all.every(c => !notLonger.has(c) && [...used].every(([route, set]) =>
        // Every route it touches misses it, and it runs beside no other.
        !set.has(c) || (routeIds.includes(route) && !followed(c, set) && !goesOn(c, set) && !all.some(o => set.has(o) && sideBySide(c, o))))),
      needsHolidays: all.some(c => c.skip_national_holidays || c.run_on_national_holidays),
    }
  }).sort((a, b) => a.lastDay.localeCompare(b.lastDay))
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
