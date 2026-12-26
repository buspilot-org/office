import { describe, expect, it } from 'vitest'
import type { Cell, FileSheet } from '../../app/utils/timetableFile'
import type { TemplateData } from '../../app/utils/timetableTemplate'
import { cellDate, cellTime, daysByName, readTimetable } from '../../app/utils/timetableFile'
import { matchRoutes, renamedStops, routeLabels, withOwn } from '../../app/utils/timetableOwn'
import { currentTemplate, emptyTemplate, mergeStops, timetableDays } from '../../app/utils/timetableTemplate'
import { decodeText, FileError, parseCsv, readSpreadsheet, sheetFacts, writeSpreadsheet } from '../../app/utils/spreadsheet'
import { pickText } from '../../app/utils/i18nText'

const JA = ['ja', 'en']
const read = (...sheets: Cell[][][]) => readTimetable(sheets.map((rows, i): FileSheet => ({ name: `S${i + 1}`, rows })), JA)
const grid = (...rows: Cell[][]): Cell[][] => [['路線', '本線'], ['方向', '往路'], ['運行日', '平日'], ['行き先表示', '病院'], [], ['停留所', 1, 2, 3], ...rows]
const times = (f: ReturnType<typeof readTimetable>) => f.doc.trips.map(t => t.stops.map(s => s.join(' ')).join(', '))

describe('a cell', () => {
  it('as a time: text, Excel times, past midnight, 0830', () => {
    const at = (days: number) => new Date(Date.UTC(1899, 11, 31) + days * 86_400_000)
    expect(['8:30', '８：３０', '8時30分', '8.05', '830', '0830', 830, at(8.5 / 24), at(1 + 10 / 1440), 8.5 / 24, '24:10', '8時'].map(cellTime))
      .toEqual(['8:30', '8:30', '8:30', '8:05', '8:30', '8:30', '8:30', '8:30', '24:10', '8:30', '24:10', '8:00'])
  })
  it('as no time: empty, or the bus passes', () => {
    expect([null, '', ' ', 'レ', 'ﾚ', '通過', '｜', '|', '↓', '-', '―', '…'].map(cellTime)).toEqual(Array.from({ length: 12 }, () => null))
  })
  it('what is no time stays as written, for the check', () => {
    expect(['運休', '8:75', '8.3', 5, true, new Date(Date.UTC(2027, 3, 1))].map(cellTime)).toEqual(['運休', '8:75', '8.3', '5', 'true', '2027-04-01'])
  })
  it('as a date', () => {
    expect(['2027-08-13', '2027/8/13', '2027年8月13日', new Date(Date.UTC(2027, 7, 13)), '8/13', '2027-02-30', null].map(cellDate))
      .toEqual(['2027-08-13', '2027-08-13', '2027-08-13', '2027-08-13', null, null, null])
  })
})

describe('kinds of day by name', () => {
  it.each([
    ['平日', 31, 'skip'], ['平日ダイヤ', 31, 'skip'], ['土日祝', 96, 'also'], ['土日・祝日', 96, 'also'], ['土休日', 96, 'also'], ['休日', 96, 'also'],
    ['日祝', 64, 'also'], ['日曜・祝日', 64, 'also'], ['土曜', 32, 'weekday'], ['土曜日', 32, 'weekday'], ['毎日', 127, 'weekday'], ['月〜金', 31, 'skip'], ['月-土', 63, 'skip'],
    ['月水金', 21, 'skip'], ['火・木', 10, 'skip'], ['Weekdays', 31, 'skip'], ['祝日', 0, 'also'],
  ])('%s', (name, weekdays, holidays) => expect(daysByName(name)).toEqual({ weekdays, holidays }))
  it('unknown ones are asked', () => expect(['スクールダイヤ', '学休日', 'A', ''].map(daysByName)).toEqual([null, null, null, null]))
})

describe('reading a timetable', () => {
  it('stops in rows, trips in columns; passing stops are left out', () => {
    const f = read(grid(['駅', '8:30', '9:00', null], ['図書館', '8:36', 'レ', null], ['病院', '8:45', '9:12', null]))
    expect(f.problems).toEqual([])
    expect(times(f)).toEqual(['s1 8:30, s2 8:36, s3 8:45', 's1 9:00, s3 9:12'])
    expect(f.doc.trips[0]).toMatchObject({ route: 'r1', direction: 0, days: 'd1', headsign: { ja: '病院' } })
    expect(f.doc.stops[0]).toEqual({ key: 's1', name: { ja: '駅' } })
    expect(f.doc.days).toEqual([{ key: 'd1', name: '平日', weekdays: 31, holidays: 'skip', extra: [], closed: [] }])
    expect(f.noClosedDays).toBe(true)
  })
  it('arrival and departure: a column, words after the name, a merged name', () => {
    const want = ['s1 8:00, s2 8:10 8:15, s3 8:30']
    expect(times(read([['路線', 'A'], ['運行日', '平日'], ['停留所', '着発', 1], ['駅', '発', '8:00'], ['病院', '着', '8:10'], [null, '発', '8:15'], ['港', '着', '8:30']]))).toEqual(want)
    expect(times(read(grid(['駅 発', '8:00'], ['病院（着）', '8:10'], ['病院（発）', '8:15'], ['港', '8:30'])))).toEqual(want)
    expect(times(read(grid(['駅', '8:00'], ['病院', '8:10'], ['病院', '8:15'], ['港', '8:30'])))).toEqual(want)
  })
  it('only a departure in one trip, and a stop that is served twice', () => {
    expect(times(read(grid(['駅', '8:00', '9:00'], ['病院 着', '8:10', null], ['病院 発', '8:15', '9:12'], ['駅', '8:30', '9:30']))))
      .toEqual(['s1 8:00, s2 8:10 8:15, s1 8:30', 's1 9:00, s2 9:12, s1 9:30'])
  })
  it('a name that ends in 着 or 発 without a space is a name', () => {
    expect(read(grid(['新発', '8:00'], ['到着', '8:10'])).doc.stops.map(s => pickText(s.name, 'ja'))).toEqual(['新発', '到着'])
  })
  it('a sign per trip, notes and trip names are no stops', () => {
    const f = read(grid(['行き先表示', '港', '', '山'], ['便名', 'A', 'B', 'C'], ['駅', '8:00', '9:00', '10:00'], ['港', '8:10', '9:10', '10:10'], ['※ 学休日は運休'], ['備考', 'x']))
    expect(f.doc.trips.map(t => pickText(t.headsign, 'ja'))).toEqual(['港', '病院', '山'])
    expect(f.doc.stops).toHaveLength(2)
    expect(f.problems).toEqual([])
  })
  it('the same stop on every sheet, whatever the width and spaces of its name', () => {
    const f = read(grid(['六ヶ所 駅', '8:00'], ['Ａ', '8:10']), [['路線', '本線'], ['方向', '復路'], ['運行日', '平日'], ['停留所', 1], ['A', '9:00'], ['六ケ所駅', '9:10']])
    expect(times(f)).toEqual(['s1 8:00, s2 8:10', 's2 9:00, s1 9:10'])
    expect(f.doc.trips.map(t => t.direction)).toEqual([0, 1])
  })
  it('directions with other words count in their order, beside 往路', () => {
    const sheet = (way: string) => [['路線', '本線'], ['方向', way], ['運行日', '平日'], ['停留所', 1], ['駅', '8:00'], ['港', '8:10']]
    expect(read(sheet('港方面'), sheet('駅方面'), sheet('港方面')).doc.trips.map(t => t.direction)).toEqual([0, 1, 0])
    expect(read(sheet('駅方面'), sheet('往路')).doc.trips.map(t => t.direction)).toEqual([1, 0])
    expect(read(sheet('a'), sheet('b'), sheet('c')).problems).toEqual([{ code: 'third_direction', sheet: '', value: 'c' }])
  })
  it('the sheets of stops, running days and dates', () => {
    const f = read(
      grid(['駅', '8:00'], ['港', '8:10']).map(r => (r[0] === '運行日' ? ['運行日', 'スクール'] : r)),
      [['停留所', 'よみがな', '英語名', '緯度', '経度', 'ID'], ['駅', 'えき', 'Station', 35, '135.5', 'D0000000-0000-4000-8000-000000000001'], ['港', null, null, null, null, 'x']],
      [['運行日', '月', '火', '水', '木', '金', '土', '日', '祝日'], ['スクール', '○', '○', '×', null, '○', null, null, '曜日どおり']],
      [['運行日', '種類', 'から', 'まで', '理由'], ['', '運休', '2027/8/13', '2027/8/15', 'お盆'], ['スクール', '運行', '2027-05-01', null, null], ['', '運休', null, null, '年末年始']],
    )
    expect(f.problems).toEqual([])
    expect(f.doc.stops[0]).toEqual({ key: 's1', name: { 'ja': '駅', 'ja-Hrkt': 'えき', 'en': 'Station' }, stop_id: 'd0000000-0000-4000-8000-000000000001', lat: 35, lng: 135.5 })
    expect(f.doc.stops[1]).toEqual({ key: 's2', name: { ja: '港' } })
    expect(f.doc.days[0]).toEqual({ key: 'd1', name: 'スクール', weekdays: 19, holidays: 'weekday', closed: [{ from: '2027-08-13', to: '2027-08-15', reason: 'お盆' }], extra: [{ from: '2027-05-01', to: '2027-05-01' }] })
    expect(f.stated).toEqual(['d1'])
    expect(f.noClosedDays).toBe(false)
  })
  it('a row that starts like a note is a stop when it has times', () => {
    expect(read(grid(['駅', '8:00'], ['注連寺', '8:05'], ['※市役所', '8:07'], ['注 学休日は運休'])).doc.stops.map(s => pickText(s.name, 'ja'))).toEqual(['駅', '注連寺', '※市役所'])
  })
  it('a sheet for Mondays is a timetable', () => {
    const f = read([['路線', '本線'], ['運行日', '月'], ['停留所', 1], ['駅', '8:00'], ['港', '8:10']])
    expect(times(f)).toEqual(['s1 8:00, s2 8:10'])
    expect(f.doc.days[0]).toMatchObject({ name: '月', weekdays: 1 })
  })
  it('a second table beside the first is said; the stops once more at the end are fine', () => {
    const top: Cell[][] = [['路線', '本線'], ['運行日', '平日']]
    expect(read([...top, ['停留所', 1, null, '停留所', 1], ['駅', '8:00', null, '港', '8:30'], ['港', '8:10', null, '駅', '8:40']]).problems).toEqual([{ code: 'second_table', sheet: 'S1', row: 3, column: 4 }])
    const f = read([...top, ['停留所', 1, '停留所'], ['駅', '8:00', '駅'], ['港', '8:10', '港']])
    expect(f.problems).toEqual([])
    expect(times(f)).toEqual(['s1 8:00, s2 8:10'])
  })
  it('columns with stop numbers or distances are no trips', () => {
    expect(times(read([['路線', '本線'], ['運行日', '平日'], ['停留所', '番号', '着発', 'キロ', 1], ['駅', 101, '発', 0, '8:00'], ['港', 102, '着', 3, '8:10']]))).toEqual(['s1 8:00, s2 8:10'])
  })
  it('a column that may be no trip is said', () => {
    const top: Cell[][] = [['路線', '本線'], ['運行日', '平日']]
    const codes = (...rows: Cell[][]) => read([...top, ...rows]).problems.map(p => [p.code, p.column])
    expect(codes(['停留所', 'ポール番号', 1], ['駅', 101, '8:00'], ['港', 102, '8:10'])).toEqual([['unclear_column', 2]])
    expect(codes(['停留所', null, 1], ['駅', '101', '8:00'], ['港', '102', '8:10'])).toEqual([['unclear_column', 2]])
    // A second table whose stops have no heading.
    expect(codes(['停留所', 1, null, 1], ['駅', '8:00', '港', '8:30'], ['港', '8:10', '駅', '8:40'])).toEqual([['unclear_column', 3]])
    // Times without a colon below a trip, and one that can't be read, are fine.
    expect(times(read([...top, ['停留所', '1便', 2], ['駅', 800, '9:00'], ['港', 810, '9:10'], ['山', 820, '運休']]))).toEqual(['s1 8:00, s2 8:10, s3 8:20', 's1 9:00, s2 9:10, s3 運休'])
  })
  it('a timetable with readings or IDs beside the stops is no sheet of stops', () => {
    const f = read([['路線', '本線'], ['運行日', '平日'], ['停留所', 'よみがな', 'ID', '1便'], ['駅', 'えき', 7, '8:00'], ['港', 'みなと', 8, '8:10']])
    expect(times(f)).toEqual(['s1 8:00, s2 8:10'])
    // Other numbers on the sheet of stops don't make it a timetable.
    expect(read(grid(['駅', '8:00'], ['港', '8:10']), [['停留所', 'よみがな', '標柱'], ['駅', 'えき', 101]]).doc.stops[0]!.name).toEqual({ 'ja': '駅', 'ja-Hrkt': 'えき' })
  })
  it('cells without a value, hidden sheets and a changed example are said', () => {
    const rows = grid(['駅', '8:00'], ['港', '8:10'])
    const f = readTimetable([{ name: 'A', rows, broken: [{ row: 7, column: 3, value: '#REF!' }] }, { name: 'B', rows, hidden: true }, { name: 'C', rows: [['記入例'], ...rows] }], JA)
    expect(f.problems).toEqual([{ code: 'bad_cell', sheet: 'A', row: 7, column: 3, value: '#REF!' }])
    expect(f.unread).toEqual(['B', 'C'])
    expect(f.doc.trips).toHaveLength(1)
  })
  it('運休 on a weekday means no bus; other words are said', () => {
    const f = read(grid(['駅', '8:00'], ['港', '8:10']), [['運行日', '月', '火', '土', '日', '祝日'], ['平日', '○', '✔', '休', '運休', '運休']])
    expect(f.doc.days[0]).toMatchObject({ weekdays: 3, holidays: 'skip' })
    expect(read(grid(['駅', '8:00'], ['港', '8:10']), [['運行日', '月', '火'], ['平日', '○', '△']]).problems).toEqual([{ code: 'bad_choice', sheet: 'S2', row: 2, column: 3, value: '△' }])
  })
  it('a kind of day that runs only on dates stays so', () => {
    const f = read(grid(['駅', '8:00'], ['港', '8:10']).map(r => (r[0] === '運行日' ? ['運行日', '休日'] : r)), [['運行日', '月', '火', '祝日'], ['休日', '', '', '運休']], [['運行日', '種類', 'から', 'まで'], ['休日', '運行', '2027-05-03', '2027-05-05']])
    expect(f.doc.days[0]).toMatchObject({ weekdays: 0, holidays: 'skip', extra: [{ from: '2027-05-03', to: '2027-05-05' }] })
    expect(f.stated).toEqual(['d1'])
  })
  it('says where something is missing', () => {
    expect(read([['停留所', 1], ['駅', '8:00'], ['港', '8:10']]).problems.map(p => p.code)).toEqual(['no_route', 'no_days'])
    expect(read(grid(['駅', '8:00'], [null, '8:05'], ['港', '8:10'])).problems).toEqual([{ code: 'no_stop_name', sheet: 'S1', row: 8 }])
    expect(read(grid(['駅', '8:00'], ['港', '8:10'], ['停留所', 1], ['港', '9:00'])).problems).toEqual([{ code: 'second_table', sheet: 'S1', row: 9 }])
    const more = read(grid(['駅', '8:00'], ['港', '8:10']),
      [['停留所', '緯度', '経度'], ['駅', 200, 135]],
      [['運行日', '月', '祝日'], ['平日', '○', 'たぶん']],
      [['運行日', '種類', 'から', 'まで'], ['平日', '運休', '8/13', ''], ['日曜', '運休', '2027-08-13', ''], ['平日', '？', '2027-08-13', '']])
    expect(more.problems.map(p => [p.code, p.sheet, p.row])).toEqual([['bad_position', 'S2', 2], ['bad_choice', 'S3', 2], ['bad_date', 'S4', 2], ['bad_choice', 'S4', 4], ['unknown_days', 'S4', 3]])
  })
  it('no timetable at all, and sheets it does not know', () => {
    expect(read([['a', 'b']])).toMatchObject({ problems: [{ code: 'no_timetable' }], unread: ['S1'] })
    expect(read(...emptyTemplate('ja').map(s => s.rows))).toMatchObject({ problems: [{ code: 'no_timetable' }], unread: [] })
    expect(read(...emptyTemplate('en').map(s => s.rows)).unread).toEqual([])
  })
  it('too many trips', () => {
    const row = (h: string): Cell[] => [h, ...Array.from({ length: 2001 }, () => '8:00')]
    expect(read(grid(row('駅'), row('港'))).problems.map(p => p.code)).toEqual(['too_many'])
  })
})

describe('with what the operator has', () => {
  const file = () => read(grid(['駅', '8:00'], ['港', '8:10']), [['路線', '本線'], ['方向', '復路'], ['運行日', 'スクール'], ['行き先表示', '駅'], ['停留所', 1], ['港', '9:00'], ['駅', '9:10']],
    [['運行日', '月', '祝日'], ['スクール', '○', '運休']])
  const routes = [{ id: 'R', name: { ja: '本線', en: 'Main' }, short_name: 'M' }]
  it('routes by name; two of the same name only by their label', () => {
    const called = (name: string) => ({ ...file().doc, routes: [{ key: 'r1', name: { ja: name } }] })
    expect(matchRoutes(file().doc, routes)).toEqual({ r1: 'R' })
    // Downloaded in English, read in Japanese.
    expect(matchRoutes(called('Main'), routes)).toEqual({ r1: 'R' })
    expect(matchRoutes(called('山手線'), routes)).toEqual({ r1: null })
    const two = [...routes, { id: 'R2', name: { ja: '本線' }, short_name: 'N' }]
    expect(matchRoutes(file().doc, two)).toEqual({ r1: undefined })
    expect(matchRoutes(called('本線 (N)'), two)).toEqual({ r1: 'R2' })
    // Without short names: every one has a number, so the bare name means none of them.
    const same = [{ id: 'b', name: { ja: '本線' } }, { id: 'a', name: { ja: '本線' } }]
    expect([...routeLabels(same, 'ja')]).toEqual([['a', '本線 (1)'], ['b', '本線 (2)']])
    expect(matchRoutes(called('本線'), same)).toEqual({ r1: undefined })
    expect(matchRoutes(called('本線 (2)'), same)).toEqual({ r1: 'b' })
  })
  it('an ID with another name is said', () => {
    const f = file()
    f.doc.stops[1]!.stop_id = 'C'
    f.stopAt.s2 = { sheet: '停留所', row: 3 }
    expect(renamedStops(f, [{ id: 'C', name: { ja: '港' } }])).toEqual([])
    expect(renamedStops(f, [{ id: 'C', name: { ja: '病院' } }])).toEqual([{ code: 'stop_renamed', sheet: '停留所', row: 3, value: '港', other: '病院' }])
    f.doc.stops[1]!.name = { ja: '港 (2)' }
    expect(renamedStops(f, [{ id: 'C', name: { ja: '港' } }])).toEqual([])
  })
  it('keeps the names we have, and asks per direction where a stop name is there twice', () => {
    const { content, answers } = withOwn(file(), { r1: 'R' }, { routes, stops: [{ id: 'A', name: { ja: '駅' } }, { id: 'B', name: { ja: '駅' } }, { id: 'C', name: { ja: '港' } }], signs: [{ route_id: 'X', direction: 0, start: 28800, headsign: { ja: '病院' } }, { route_id: 'R', direction: 0, start: 100, headsign: { ja: '病院', en: 'Hospital' } }] })
    expect(content.routes).toEqual([{ key: 'r1', name: { ja: '本線', en: 'Main' }, route_id: 'R' }])
    expect(content.stops.map(s => s.key)).toEqual(['s2', 's1-1', 's1-2'])
    expect(content.trips.map(t => t.stops.map(s => s[0]))).toEqual([['s1-1', 's2'], ['s2', 's1-2']])
    expect(content.trips.map(t => t.headsign)).toEqual([{ ja: '病院', en: 'Hospital' }, { ja: '駅' }])
    expect(answers).toEqual({ 'days_unknown:d2:1:skip': true })
  })
  it('an ID that is gone counts as a name; a new route is answered', () => {
    const f = file()
    f.doc.stops[0]!.stop_id = 'gone'
    f.doc.stops[1]!.stop_id = 'C'
    const { content, answers } = withOwn(f, { r1: null }, { routes, stops: [{ id: 'C', name: { ja: '港（北）' } }], signs: [] })
    expect(content.stops).toEqual([{ key: 's1', name: { ja: '駅' }, stop_id: undefined }, { key: 's2', name: { ja: '港（北）' }, stop_id: 'C' }])
    expect(content.routes[0]).toEqual({ key: 'r1', name: { ja: '本線' } })
    expect(answers['route_same_name:r1']).toBe(true)
    // Nobody was asked where there is no such route yet: there may be one by the time it starts.
    expect(withOwn(f, { r1: null }, { routes: [], stops: [], signs: [] }).answers).toEqual({ 'days_unknown:d2:1:skip': true })
  })
})

describe('the template', () => {
  it('rows for trips with other stops, also a loop', () => {
    expect(mergeStops([['a', 'b', 'c'], ['a', 'c', 'd']])).toEqual(['a', 'b', 'c', 'd'])
    expect(mergeStops([['a', 'b', 'c', 'a'], ['a', 'x', 'c', 'a']]).filter(x => x !== 'b' && x !== 'x')).toEqual(['a', 'c', 'a'])
    const lists = [['a', 'b', 'c', 'd'], ['d', 'c', 'b'], ['b', 'a', 'd'], ['a']]
    const rows = mergeStops(lists)
    for (const l of lists) {
      let at = -1
      for (const s of l) expect(at = rows.indexOf(s, at + 1)).toBeGreaterThan(-1)
    }
  })

  const calendar = (id: string, name: string, weekdays: number, start: string, end: string, more = {}) =>
    ({ id, name, weekdays, start_date: start, end_date: end, skip_national_holidays: true, run_on_national_holidays: false, calendar_exception: [], ...more })
  const pattern = (id: string, direction: number | null, ...stops: [string, number, number?][]) => ({ id, route_id: 'R', direction, stops: stops.map(([stop_id, a, d]) => ({ stop_id, arrival: a, departure: d ?? a })) })
  const A = 'a0000000-0000-4000-8000-000000000001'
  const B = 'a0000000-0000-4000-8000-000000000002'
  const C = 'a0000000-0000-4000-8000-000000000003'
  const data = (): TemplateData => ({
    routes: [{ id: 'R', name: { ja: '本線' }, short_name: 'M' }],
    patterns: [pattern('p', 0, [A, 0], [B, 300, 360], [C, 600]), pattern('q', 0, [A, 0], [C, 420]), pattern('back', 1, [C, 0], [B, 95])],
    trips: [
      { pattern_id: 'q', service_calendar_id: 'wk', start_time: 32400, headsign: { ja: '港' } },
      { pattern_id: 'p', service_calendar_id: 'wk', start_time: 86100, headsign: { ja: '港' } },
      { pattern_id: 'back', service_calendar_id: 'we', start_time: 36000, headsign: null },
      { pattern_id: 'p', service_calendar_id: 'old', start_time: 3600, headsign: null },
    ],
    calendars: [
      calendar('wk', '平日', 31, '2026-04-01', '2027-12-31', { calendar_exception: [{ start_date: '2027-08-13', end_date: '2027-08-15', type: 'removed', reason: 'お盆' }, { start_date: '2026-08-13', end_date: '2026-08-15', type: 'removed' }] }),
      calendar('we', '学校の日', 96, '2026-04-01', '2027-12-31', { skip_national_holidays: false, run_on_national_holidays: true }),
      calendar('old', '平日', 31, '2025-04-01', '2026-03-31'),
    ],
    stops: [{ id: A, name: { 'ja': '駅', 'ja-Hrkt': 'えき' }, coordinates: [135, 35] }, { id: B, name: { ja: '港' }, coordinates: [135.1, 35] }, { id: C, name: { ja: '港' }, coordinates: null }],
  })
  const text = (v: unknown) => pickText(v, 'ja')
  const labels = new Map([['R', '本線']])

  it.each(['ja', 'en'] as const)('comes back as the same timetable, through Excel (%s)', async (lang) => {
    const sheets = currentTemplate(data(), labels, text, lang, '2027-01-10')
    const blob = await writeSpreadsheet(sheets)
    const f = readTimetable(await readSpreadsheet(new File([blob], 'x.xlsx')), JA)
    expect(f.problems).toEqual([])
    expect(f.unread).toEqual([])
    const stop = new Map(f.doc.stops.map(s => [s.key, s.stop_id]))
    expect(f.doc.trips.map(t => [t.direction, t.stops.map(([k, ...x]) => [stop.get(k), ...x])])).toEqual([
      [0, [[A, '9:00'], [C, '9:07']]],
      [0, [[A, '23:55'], [B, '24:00', '24:01'], [C, '24:05']]],
      [1, [[C, '10:00'], [B, '10:01:35']]],
    ])
    expect(f.doc.trips.map(t => t.headsign)).toEqual([{ ja: '港' }, { ja: '港' }, null])
    expect(f.doc.days.map(d => [d.name, d.weekdays, d.holidays, d.closed])).toEqual([
      ['平日', 31, 'skip', [{ from: '2027-08-13', to: '2027-08-15', reason: 'お盆' }]], ['学校の日', 96, 'also', []],
    ])
    expect(f.doc.stops.find(s => s.stop_id === A)).toMatchObject({ name: { 'ja': '駅', 'ja-Hrkt': 'えき' }, lat: 35, lng: 135 })
  })
  it('the timetable in use, or the next one where one is set', () => {
    const d = data()
    d.calendars = [...d.calendars.map(c => ({ ...c, end_date: c.end_date > '2027-03-31' ? '2027-03-31' : c.end_date })), calendar('next', '平日', 31, '2027-04-01', '2028-03-31')]
    d.trips = [...d.trips, { pattern_id: 'p', service_calendar_id: 'next', start_time: 28800, headsign: null }]
    const on = (day?: string) => readTimetable(currentTemplate(d, labels, text, 'ja', '2027-01-10', day), JA).doc.trips.map(t => [t.direction, t.stops[0]![1]])
    expect(timetableDays(d, '2027-01-10')).toEqual(['2027-01-10', '2027-04-01'])
    expect(on()).toEqual([[0, '9:00'], [0, '23:55'], [1, '10:00']])
    expect(on('2027-04-01')).toEqual([[0, '8:00']])
    // The first Sunday of the next one belongs to it.
    d.calendars = [...d.calendars, calendar('nextwe', '土日', 96, '2027-04-03', '2028-03-31')]
    d.trips = [...d.trips, { pattern_id: 'back', service_calendar_id: 'nextwe', start_time: 39600, headsign: null }]
    expect(timetableDays(d, '2027-01-10')).toEqual(['2027-01-10', '2027-04-01'])
    expect(on('2027-04-01')).toEqual([[0, '8:00'], [1, '11:00']])
  })
  it('a festival does not push the timetable out', () => {
    const d = data()
    d.calendars = [...d.calendars, calendar('fest', '祭り', 127, '2027-05-03', '2027-05-05')]
    d.trips = [...d.trips, { pattern_id: 'p', service_calendar_id: 'fest', start_time: 28800, headsign: null }]
    // 祝日 5/3 to 5/5, only on weekdays: its days one by one, so it doesn't go on all year.
    d.calendars = [...d.calendars, calendar('term', '試験', 31, '2027-05-06', '2027-05-11', { calendar_exception: [{ start_date: '2027-05-07', end_date: '2027-05-07', type: 'removed' }] })]
    d.trips = [...d.trips, { pattern_id: 'p', service_calendar_id: 'term', start_time: 30600, headsign: null }]
    d.holidays = [{ date: '2027-05-06' }]
    const f = readTimetable(currentTemplate(d, labels, text, 'ja', '2027-01-10'), JA)
    expect(f.problems).toEqual([])
    expect(f.doc.trips).toHaveLength(5)
    const day = (name: string) => f.doc.days.find(x => x.name === name)
    expect(day('祭り')).toMatchObject({ weekdays: 0, holidays: 'skip', extra: [{ from: '2027-05-03', to: '2027-05-05' }] })
    expect(day('試験')).toMatchObject({ weekdays: 0, extra: [{ from: '2027-05-10', to: '2027-05-11' }] })
    expect(day('平日')).toMatchObject({ weekdays: 31, extra: [] })
    expect(timetableDays(d, '2027-01-10')).toEqual(['2027-01-10'])
  })
  it('a route that has not started yet', () => {
    const d = data()
    expect(timetableDays(d, '2026-01-01')).toEqual(['2026-01-01', '2026-04-01'])
    d.trips = d.trips.filter(t => t.service_calendar_id !== 'old')
    expect(timetableDays(d, '2026-01-01')).toEqual(['2026-01-01'])
    expect(readTimetable(currentTemplate(d, labels, text, 'ja', '2026-01-01'), JA).doc.trips).toHaveLength(3)
  })
  it('sheet names that Excel takes', () => {
    const d = data()
    d.routes = [{ id: 'R', name: { ja: `[a/b]${'長'.repeat(40)}` } }]
    const names = currentTemplate(d, routeLabels(d.routes, 'ja'), text, 'ja', '2027-01-10').map(s => s.name)
    expect(new Set(names).size).toBe(names.length)
    for (const n of names) expect(n).toMatch(/^[^[\]:*?/\\]{1,31}$/)
  })
})

describe('files', () => {
  it('CSV in UTF-8 and Shift_JIS, quoted cells, tabs', async () => {
    expect(parseCsv('a,"b, ""c""\r\nd",\r\n\r\n8:00,9:00')).toEqual([['a', 'b, "c"\r\nd', null], [null], ['8:00', '9:00']])
    expect(parseCsv('a\tb\n1\t2\n')).toEqual([['a', 'b'], ['1', '2']])
    expect(decodeText(new Uint8Array([0xEF, 0xBB, 0xBF, 0xE9, 0xA7, 0x85]))).toBe('駅')
    expect(decodeText(new Uint8Array([0x89, 0x77]))).toBe('駅')
    expect(await readSpreadsheet(new File(['停留所,1\n駅,8:00'], 'a.csv'))).toEqual([{ name: 'a.csv', rows: [['停留所', '1'], ['駅', '8:00']] }])
  })
  it('says what is wrong with a file', async () => {
    const trouble = (bytes: BlobPart, name: string) => readSpreadsheet(new File([bytes], name)).then(() => null, e => (e instanceof FileError ? e.trouble : e))
    expect(await trouble(new Uint8Array(5_000_001), 'a.csv')).toBe('too_big')
    expect(await trouble(new Uint8Array([0xD0, 0xCF, 0x11]), 'a.xls')).toBe('old_excel')
    expect(await trouble('%PDF', 'a.pdf')).toBe('not_readable')
    expect(await trouble('PK broken', 'a.xlsx')).toBe('not_readable')
  })
  it('errors and formulas without a value are found, and hidden sheets', async () => {
    const { strToU8, zipSync } = await import('fflate')
    const make = (cells: string) => zipSync(Object.fromEntries(Object.entries({
      '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
      'xl/workbook.xml': '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="A &amp; B" sheetId="1" state="hidden" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml': `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="16384"/></cols><sheetData>${cells}</sheetData></worksheet>`,
    }).map(([k, v]) => [k, strToU8(v)])))
    const open = (cells: string) => readSpreadsheet(new File([make(cells) as BlobPart], 'a.xlsx'))
    const cells = '<row r="2"><c r="A2" t="e"><v>#VALUE!</v></c><c r="B2"><f>C9</f></c><c r="C2" s="1"/><c r="D2" t="str"><f>IF(1,"")</f><v></v></c><c r="E2"><f>D2+1</f><v></v></c><c r="F2"><f>D2+1</f><v/></c><c r="AA2"><f>1+1</f><v>2</v></c></row>'
    const [sheet] = await open(cells)
    expect(sheet).toMatchObject({ name: 'A & B', hidden: true, broken: [{ row: 2, column: 1, value: '#VALUE!' }, { row: 2, column: 2, value: '=' }, { row: 2, column: 5, value: '=' }, { row: 2, column: 6, value: '=' }] })
    // Rows count as in Excel, also below empty ones.
    expect(sheet!.rows[1]![26]).toBe(2)
    await expect(open('<row r="1"><c r="XFD1"><v>1</v></c></row><row r="3000"><c r="A3000"><v>1</v></c></row>')).rejects.toMatchObject({ trouble: 'too_wide', sheet: 'A & B' })
    expect(sheetFacts(new Map()).size).toBe(0)
  })
  it('refuses a small file that unpacks to a huge one', async () => {
    const { zipSync } = await import('fflate')
    const zip = zipSync({ 'xl/worksheets/sheet1.xml': new Uint8Array(61_000_000) })
    expect(zip.length).toBeLessThan(1_000_000)
    await expect(readSpreadsheet(new File([zip as BlobPart], 'a.xlsx'))).rejects.toMatchObject({ trouble: 'too_big' })
  })
})
