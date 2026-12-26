import { describe, expect, it } from 'vitest'
import { dayRuns, documentTime, lastTakeBackDay, openPoints, relevantChecks, routeChanges, routesWithoutLine, timetableOn, timetableRefusal, tripTimes, withPair } from '../../app/utils/newTimetable'
import type { DocDay, DocTrip, ReadyPreview, TimetableCheck, TimetableDoc } from '../../app/utils/newTimetable'

const trip = (stops: string, more: Partial<DocTrip> = {}): DocTrip => ({ route: 'r', days: 'wk', stops: stops.split(', ').map(s => s.split(' ') as [string, string, string?]), ...more })
const times = (stops: string) => tripTimes(trip(stops)).map(x => [x.arrival, x.departure])
const at = (...list: number[]) => list.map(x => [x, x])

describe('times of the document, as the server reads them (99_timetable_drafts_test.sql)', () => {
  it('reads clock times, also in full width and after midnight', () => {
    expect(['8:30', '08:30:15', '８：３０', '24:10', '47:59', '48:00', '8:60', '8.30', 'レ', ''].map(documentTime))
      .toEqual([30600, 30615, 30600, 87000, 172740, null, null, null, null, null])
  })
  it('counts on after midnight; by day the times stay as they are', () => {
    expect(times('a 23:50, b 23:58 0:02, c 0:10, d 1:00')).toEqual([[85800, 85800], [86280, 86520], [87000, 87000], [90000, 90000]])
    expect(times('a 23:50, b 24:10, c 24:20')).toEqual(at(85800, 87000, 87600))
    expect(times('a 9:00, b 8:00')).toEqual(at(32400, 28800))
  })
  it('a trip may mix 0:10 and 24:10', () => {
    expect(times('a 23:50, b 0:10, c 24:20, d 0:30')).toEqual(at(85800, 87000, 87600, 88200))
    expect(times('a 23:50, b 24:05 0:07, c 24:20')).toEqual([[85800, 85800], [86700, 86820], [87600, 87600]])
    expect(times('a 24:10, b 0:20, c 24:30')).toEqual(at(87000, 87600, 88200))
    expect(times('a 17:00, b 24:10, c 0:20')).toEqual(at(61200, 87000, 87600))
  })
})

describe('days', () => {
  const day = (more: Partial<DocDay>): DocDay => ({ key: 'wk', name: '平日', weekdays: 31, holidays: 'skip', ...more })
  // 2027-02-11 is a Thursday and a national holiday, 2027-02-13 a Saturday.
  const holidays = [{ date: '2027-02-11' }]
  it('weekdays and national holidays', () => {
    expect(dayRuns(day({}), '2027-02-10', holidays)).toBe(true)
    expect(dayRuns(day({}), '2027-02-11', holidays)).toBe(false)
    expect(dayRuns(day({ holidays: 'weekday' }), '2027-02-11', holidays)).toBe(true)
    expect(dayRuns(day({ weekdays: 96, holidays: 'also' }), '2027-02-11', holidays)).toBe(true)
    expect(dayRuns(day({ weekdays: null }), '2027-02-10', holidays)).toBe(false)
  })
  it('an extra day wins over a closed one, a closed one over a holiday', () => {
    const range = [{ from: '2027-02-11', to: '2027-02-13' }]
    expect(dayRuns(day({ closed: range, holidays: 'also' }), '2027-02-11', holidays)).toBe(false)
    expect(dayRuns(day({ closed: range, extra: range }), '2027-02-13', holidays)).toBe(true)
  })
})

const doc: TimetableDoc = {
  version: 1,
  stops: ['a', 'b', 'c'].map(key => ({ key, name: { ja: key } })),
  routes: [{ key: 'r', name: { ja: '本線' }, route_id: 'R1' }, { key: 'n', name: { ja: '新線' } }],
  days: [{ key: 'wk', name: '平日', weekdays: 31, holidays: 'skip' }, { key: 'we', name: '土日', weekdays: 96, holidays: 'also' }],
  trips: [trip('a 9:00, b 9:10'), trip('a 8:00, b 8:10'), trip('a 8:30, c 8:40'), trip('a 7:00, b 7:10', { days: 'we' }), trip('b 7:00, c 7:10', { route: 'n' })],
}
const ending = (id: string, start: number) => ({ trip_id: id, route_id: 'r1', pattern_id: 'p', start_time: start, headsign: null })
const preview: ReadyPreview = {
  checks: [], can_apply: true, fingerprint: 'f', takes_back: [],
  routes: [{ key: 'r', route_id: 'R1', new: 3, unchanged: 1, ending: 2 }, { key: 'n', route_id: null, new: 1, unchanged: 0, ending: 0 }],
  trips: [{ trip: 0, trip_id: null }, { trip: 1, trip_id: null }, { trip: 2, trip_id: 'same' }, { trip: 3, trip_id: null }, { trip: 4, trip_id: null }],
  ending: [ending('e1', 28500), ending('e2', 60000)],
  pairs: [{ trip_id: 'e1', trip: 1, minutes: 5 }],
  shifts: { by_hand: [], without_replacement: [], lost: [] },
  stops: { a: 'A', b: 'B', c: 'C' },
}

it('the finished timetable of a day: by stops, trips by start', () => {
  const grids = timetableOn(doc, 'r', '2027-02-10', [])
  expect(grids.map(g => [g.stops, g.columns.map(c => c.trip)])).toEqual([[['a', 'b'], [1, 0]], [['a', 'c'], [2]]])
  expect(timetableOn(doc, 'r', '2027-02-13', []).map(g => g.columns.map(c => c.trip))).toEqual([[3]])
  expect(timetableOn(doc, 'n', '2027-02-13', [])).toEqual([])
})

it('what changes on each route: every trip in one place', () => {
  const [r, n] = routeChanges(doc, preview)
  expect(r!.changed.map(c => [c.ending.trip_id, c.pair.trip])).toEqual([['e1', 1]])
  expect(r!.gone.map(e => e.trip_id)).toEqual(['e2'])
  expect(r!.added).toEqual([3, 0])
  expect(r!.unchanged).toEqual([2])
  expect(r!.trips).toEqual([3, 1, 2, 0])
  expect(n).toMatchObject({ routeId: null, added: [4], changed: [], gone: [] })
})

it('routes whose bus can\'t be shown: no line with the same stops', () => {
  const line = (stops: string[], shape: string | null = 's') => ({ route_id: 'r1', shape_id: shape, stops })
  const names = (patterns: Parameters<typeof routesWithoutLine>[2]) => routesWithoutLine(doc, preview, patterns).map(r => r.key)
  expect(names([line(['A', 'B'])])).toEqual(['n'])
  expect(names([line(['A', 'B'], null), line(['A', 'C'])])).toEqual(['r', 'n'])
})

it('what stands in the way: answered questions and hints don\'t', () => {
  const check = (level: 'must_fix' | 'question' | 'hint', code: string, answered?: boolean) => ({ level, code, id: code, answered })
  const { general } = openPoints([check('must_fix', 'date_too_early'), check('must_fix', 'time_backwards'), check('question', 'days_unknown', false), check('question', 'long_wait', true), check('hint', 'too_fast')])
  expect(general.map(p => p.code)).toEqual(['date_too_early'])
})

it('refusals, pairs and the last day to take back', () => {
  expect(timetableRefusal({ code: '40001', hint: 'timetable:preview_again' })).toBe('preview_again')
  expect(timetableRefusal({ hint: 'limit:trips_per_operator:5' })).toBeNull()
  expect(timetableRefusal(null)).toBeNull()
  expect(withPair({ 'pair:x': 1, 'long_wait:y': 'ok' }, 'x', null)).toEqual({ 'pair:x': null, 'long_wait:y': 'ok' })
  expect(lastTakeBackDay('2027-04-01')).toBe('2027-03-30')
})

it('days nobody has said yet are asked for, not also called empty', () => {
  const checks = [{ level: 'must_fix', code: 'days_empty', id: 'e:a', days: 'a' }, { level: 'must_fix', code: 'days_empty', id: 'e:b', days: 'b' }, { level: 'question', code: 'days_unknown', id: 'u', days: 'a', answered: false }] as unknown as TimetableCheck[]
  expect(relevantChecks(checks).map(c => c.id)).toEqual(['e:b', 'u'])
})
