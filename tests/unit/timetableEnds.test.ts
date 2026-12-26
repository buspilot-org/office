import { describe, expect, it } from 'vitest'
import { holidaysKnownUntil, longerUntil, timetableEnds } from '../../app/utils/timetableEnds'
import { tripDays } from '../../app/utils/patternDates'

const calendar = (id: string, start: string, end: string, weekdays = 31) => ({ id, start_date: start, end_date: end, weekdays, skip_national_holidays: false, run_on_national_holidays: false })
const patterns = ['a', 'b'].map(r => ({ id: `p-${r}`, route_id: r, archived_at: null }))
const on = (route: string, ...calendars: string[]) => calendars.map(c => ({ pattern_id: `p-${route}`, service_calendar_id: c }))
const TODAY = '2027-03-10'
type Args = Parameters<typeof timetableEnds>
const ends = (trips: Args[0], calendars: Args[2], active = ['a', 'b']) =>
  timetableEnds(trips, patterns, calendars, new Set(active), TODAY).map(e => [e.lastDay, e.routeIds, e.calendarIds, e.canExtend])

describe('timetables that run out', () => {
  const old = calendar('old', '2026-04-01', '2027-03-31')
  it('30 days ahead, not earlier and not once it is over', () => {
    expect(ends(on('a', 'c'), [calendar('c', '2026-04-01', '2027-04-09')])).toEqual([['2027-04-09', ['a'], ['c'], true]])
    expect(ends(on('a', 'c'), [calendar('c', '2026-04-01', '2027-04-10')])).toEqual([])
    expect(ends(on('a', 'c'), [calendar('c', '2026-04-01', '2027-03-10')])).toHaveLength(1)
    expect(ends(on('a', 'c'), [calendar('c', '2026-04-01', '2027-03-09')])).toEqual([])
  })
  it('not when a later timetable follows, on a switched-off route or for a few event days', () => {
    expect(ends(on('a', 'old', 'new'), [old, calendar('new', '2027-04-01', '2027-04-05')])).toEqual([])
    expect(ends(on('a', 'old'), [old], ['b'])).toEqual([])
    expect(ends(on('a', 'c'), [calendar('c', '2027-03-12', '2027-03-14')])).toEqual([])
  })
  it('weekdays run out while weekends go on; extra trips on weekdays that go on anyway don\'t', () => {
    expect(ends(on('a', 'old', 'we'), [old, calendar('we', '2026-04-01', '2027-12-31', 96)])).toEqual([['2027-03-31', ['a'], ['old'], true]])
    expect(ends(on('a', 'old', 'all'), [old, calendar('all', '2026-04-01', '2027-12-31', 127)])).toEqual([])
  })
  it('routes that share a calendar are extended together, with all of their calendars', () => {
    const we = calendar('we', '2026-04-01', '2027-03-28', 96)
    expect(ends([...on('a', 'old'), ...on('b', 'old', 'we')], [old, we])).toEqual([['2027-03-28', ['a', 'b'], ['old', 'we'], true]])
  })
  it('no button when it would bring back the old timetable of another route', () => {
    expect(ends([...on('a', 'old'), ...on('b', 'old', 'new')], [old, calendar('new', '2027-04-01', '2027-12-31')])).toEqual([['2027-03-31', ['a'], ['old'], false]])
  })
})

describe('until when to extend', () => {
  const until = (lastDay: string, needsHolidays: boolean, known: string | null) => longerUntil({ lastDay, needsHolidays }, known)
  it('a year longer, also around the end of February', () => {
    expect(until('2027-03-31', false, null)).toBe('2028-03-31')
    expect(until('2027-02-28', false, null)).toBe('2028-02-29')
    expect(until('2028-02-29', false, null)).toBe('2029-02-28')
    expect(until('2028-02-28', false, null)).toBe('2029-02-28')
  })
  it('not beyond the known holidays, when they matter', () => {
    expect(until('2027-03-31', true, '2027-12-31')).toBe('2027-12-31')
    expect(until('2027-12-31', true, '2027-12-31')).toBeNull()
    expect(until('2027-03-31', true, null)).toBeNull()
    expect(holidaysKnownUntil([{ date: '2027-11-23' }, { date: '2026-01-01' }])).toBe('2027-12-31')
    expect(holidaysKnownUntil([])).toBeNull()
  })
})

it('when a trip runs, by its calendar', () => {
  const c = (start: string, end: string, extra?: string) => ({ start_date: start, end_date: end, calendar_exception: extra ? [{ type: 'added', start_date: extra, end_date: extra }] : [] })
  expect(tripDays(c('2026-04-01', '2027-03-09'), TODAY)).toEqual({ use: 'over', from: null, until: '2027-03-09' })
  expect(tripDays(c('2026-04-01', '2027-03-09', '2027-03-20'), TODAY)).toEqual({ use: 'now', from: null, until: '2027-03-20' })
  expect(tripDays(c('2027-04-01', '2028-03-31'), TODAY)).toEqual({ use: 'later', from: '2027-04-01', until: null })
  expect(tripDays(c('2026-04-01', '2027-12-31'), TODAY)).toEqual({ use: 'now', from: null, until: null })
  expect(tripDays(undefined, TODAY).use).toBe('now')
})
