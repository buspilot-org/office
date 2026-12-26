// The template for a new timetable (office#216): the current timetable as
// sheets to edit in Excel and read back (utils/timetableFile), or empty sheets
// with an example. One sheet per route, direction and kind of day, stops in
// rows and trips in columns.
import type { Cell, FileSheet } from './timetableFile'
import type { OwnRoute } from './timetableOwn'
import type { DocDay } from './newTimetable'
import type { LngLat } from './wkb'
import { addDays, holidayMode } from './calendar'
import { KANA } from './gtfs'
import { dayRuns } from './newTimetable'
import { exampleRows, FILE_WORDS, fileTime, nameKey } from './timetableFile'
import { uniqueLabels } from './timetableOwn'

export interface TemplatePattern { id: string, route_id: string, direction: number | null, stops: { stop_id: string, arrival: number, departure: number }[] }
export interface TemplateTrip { pattern_id: string, service_calendar_id: string, start_time: number, headsign: unknown }
export interface TemplateCalendar {
  id: string
  name: string
  weekdays: number
  start_date: string
  end_date: string
  skip_national_holidays: boolean
  run_on_national_holidays: boolean
  calendar_exception: { start_date: string, end_date: string, type: string, reason?: string | null }[]
}
export interface TemplateStop { id: string, name: unknown, coordinates: LngLat | null }
export interface TemplateData {
  /** Those to write, in this order. */
  routes: readonly OwnRoute[]
  patterns: readonly TemplatePattern[]
  trips: readonly TemplateTrip[]
  calendars: readonly TemplateCalendar[]
  stops: readonly TemplateStop[]
  /** National holidays, for calendars that treat them in their own way. */
  holidays?: readonly { date: string }[]
}
/** `heads`: rows (from 0) to print bold. `widths`: of the first columns, in characters. */
export interface TemplateSheet extends FileSheet { heads: number[], widths: number[] }

type Lang = 'ja' | 'en'
const word = (lang: Lang, w: Exclude<keyof typeof FILE_WORDS['ja'], 'week'>) => FILE_WORDS[lang][w][0]

/** Rows that hold every one of these lists of stops in its order. */
export function mergeStops(lists: readonly (readonly string[])[]): string[] {
  let rows: string[] = []
  for (const list of [...lists].sort((a, b) => b.length - a.length)) {
    const same = common(rows, list)
    const next: string[] = []
    let r = 0
    let l = 0
    for (const [i, j] of [...same, [rows.length, list.length] as const]) {
      next.push(...rows.slice(r, i), ...list.slice(l, j))
      if (i < rows.length) next.push(rows[i]!)
      r = i + 1
      l = j + 1
    }
    rows = next
  }
  return rows
}

/** The longest common part of two lists, as pairs of places. */
function common(a: readonly string[], b: readonly string[]): [number, number][] {
  const n = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) n[i]![j] = a[i] === b[j] ? n[i + 1]![j + 1]! + 1 : Math.max(n[i + 1]![j]!, n[i]![j + 1]!)
  }
  const out: [number, number][] = []
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) out.push([i++, j++])
    else if (n[i + 1]![j]! >= n[i]![j + 1]!) i++
    else j++
  }
  return out
}

const lastDay = (c: TemplateCalendar) => c.calendar_exception.reduce((d, e) => (e.type === 'added' && e.end_date > d ? e.end_date : d), c.end_date)

/** Whether a calendar is an exception within another: on the same weekdays, and over before it. */
const inside = (c: TemplateCalendar, other: TemplateCalendar) =>
  other.start_date <= c.start_date && lastDay(other) > lastDay(c) && (c.weekdays === 0 || (c.weekdays & other.weekdays) !== 0)

/** The days of such an exception one by one: a kind of day in the file has no end, so its weekdays would go on all year. */
function asDates(c: TemplateCalendar, day: DocDay, holidays: TemplateData['holidays'], today: string): Pick<DocDay, 'weekdays' | 'holidays' | 'extra' | 'closed'> {
  const extra: NonNullable<DocDay['extra']> = []
  const dates = c.calendar_exception.filter(e => e.type === 'added').map(e => e.start_date)
  const first = [c.start_date, ...dates].sort()[0]!
  for (let d = first > today ? first : today; d <= lastDay(c); d = addDays(d, 1)) {
    if (!dayRuns(d >= c.start_date && d <= c.end_date ? day : { ...day, weekdays: 0, holidays: 'skip' }, d, holidays ?? [])) continue
    const before = extra.at(-1)
    if (before && addDays(before.to, 1) === d) before.to = d
    else extra.push({ from: d, to: d })
  }
  return { weekdays: 0, holidays: 'skip', extra, closed: [] }
}

/** A kind of day for each calendar, the same one for calendars that run on the same days. Past days are left out. */
function kindsOfDay(calendars: readonly TemplateCalendar[], exceptions: ReadonlySet<string>, holidays: TemplateData['holidays'], today: string) {
  const kinds = new Map<string, DocDay & { calendars: string[] }>()
  for (const c of calendars) {
    const mode = holidayMode(c)
    const dates = (type: string) => c.calendar_exception.filter(e => e.type === type && e.end_date >= today)
      .map(e => ({ from: e.start_date, to: e.end_date, ...(e.reason && { reason: e.reason }) }))
      .sort((a, b) => a.from.localeCompare(b.from))
    const [extra, closed] = [dates('added'), dates('removed')]
    const usual: DocDay = { key: c.id, name: c.name, weekdays: c.weekdays, holidays: mode === 'always' ? 'also' : mode, extra, closed }
    const day = exceptions.has(c.id) ? { ...usual, ...asDates(c, usual, holidays, today) } : usual
    const dated = (list: DocDay['extra']) => list!.map(d => [d.from, d.to])
    const rule = JSON.stringify([day.weekdays, day.holidays, dated(day.extra), dated(day.closed)])
    const kind = kinds.get(rule)
    if (kind) kind.calendars.push(c.id)
    else kinds.set(rule, { ...day, calendars: [c.id] })
  }
  const list = [...kinds.values()]
  const names = uniqueLabels(list.map(k => ({ ...k, id: k.key })), k => k.name)
  for (const k of list) k.name = names.get(k.key)!
  return { list, of: new Map(list.flatMap(k => k.calendars.map((id): [string, DocDay] => [id, k]))) }
}

/**
 * The trips in the timetable on a day: of calendars that hold then, and of
 * those that start within a week where nothing else runs on their weekdays (the
 * first Sunday), or that are over before one that holds, such as お盆. A route without any on that day: from its next first day.
 */
function tripsOn<T extends { route: string, calendar: TemplateCalendar }>(trips: readonly T[], on: string): T[] {
  const left = trips.filter(t => lastDay(t.calendar) >= on)
  return [...new Set(left.map(t => t.route))].flatMap((route) => {
    const mine = left.filter(t => t.route === route)
    const from = mine.some(t => t.calendar.start_date <= on) ? on : mine.reduce((d, t) => (t.calendar.start_date < d ? t.calendar.start_date : d), '9999')
    const now = mine.filter(t => t.calendar.start_date <= from)
    const taken = now.reduce((m, t) => m | t.calendar.weekdays, 0)
    return mine.filter(t => now.includes(t) || now.some(n => inside(t.calendar, n.calendar)) || (t.calendar.start_date <= addDays(from, 6) && (t.calendar.weekdays & taken) === 0))
  })
}

type Usable = Pick<TemplateData, 'trips' | 'calendars'> & { routes: readonly { id: string }[], patterns: readonly { id: string, route_id: string }[] }
function usableTrips<P extends { id: string, route_id: string }>(data: { routes: readonly { id: string }[], patterns: readonly P[], trips: readonly TemplateTrip[], calendars: readonly TemplateCalendar[] }) {
  const patterns = new Map(data.patterns.map(p => [p.id, p]))
  const calendars = new Map(data.calendars.map(c => [c.id, c]))
  const chosen = new Set(data.routes.map(r => r.id))
  return data.trips.flatMap((trip) => {
    const pattern = patterns.get(trip.pattern_id)
    const calendar = calendars.get(trip.service_calendar_id)
    return pattern && calendar && chosen.has(pattern.route_id) ? [{ ...trip, pattern, calendar, route: pattern.route_id }] : []
  })
}

/** The days from which these routes have another timetable: today, and later ones that are already set. */
export function timetableDays(data: Usable, today: string): string[] {
  const trips = usableTrips(data)
  const seen = new Set<string>()
  return [today, ...new Set(trips.filter(t => !trips.some(o => o.route === t.route && inside(t.calendar, o.calendar))).map(t => t.calendar.start_date).filter(d => d > today).sort())].filter((day) => {
    const key = [...new Set(tripsOn(trips, day).map(t => `${t.route} ${t.calendar.id}`))].sort().join()
    return key !== '' && !seen.has(key) && !!seen.add(key)
  })
}

/** The timetable these routes have on a day, as sheets. `labels`: what each route is called, unlike any other of the operator. */
export function currentTemplate(data: TemplateData, labels: ReadonlyMap<string, string>, text: (v: unknown) => string, lang: Lang, today: string, on = today): TemplateSheet[] {
  const trips = tripsOn(usableTrips(data).filter(t => t.pattern.stops.length > 0), on)
  const exceptions = new Set(trips.filter(t => trips.some(o => o.route === t.route && inside(t.calendar, o.calendar))).map(t => t.calendar.id))
  const kinds = kindsOfDay(data.calendars.filter(c => trips.some(t => t.calendar.id === c.id)), exceptions, data.holidays, today)
  const used = new Set(trips.flatMap(t => t.pattern.stops.map(s => s.stop_id)))
  const stops = data.stops.filter(s => used.has(s.id))
  const stopNames = uniqueLabels(stops, s => fileName(s.name, text))

  const out: TemplateSheet[] = []
  for (const route of data.routes) {
    const mine = trips.filter(t => t.pattern.route_id === route.id)
    for (const direction of [0, 1, null]) {
      for (const kind of kinds.list) {
        const list = mine.filter(t => t.pattern.direction === direction && kinds.of.get(t.calendar.id) === kind).sort((a, b) => a.start_time - b.start_time)
        if (list.length === 0) continue
        out.push(grid(list, labels.get(route.id) ?? text(route.name), direction, kind.name))
      }
    }
  }
  function grid(list: typeof trips, route: string, direction: number | null, days: string): TemplateSheet {
    const rows = mergeStops([...new Map(list.map(t => [JSON.stringify(t.pattern.stops.map(s => s.stop_id)), t.pattern.stops.map(s => s.stop_id)])).values()])
    // Which row each stop of a trip stands in, and where the bus waits.
    const placed = list.map((t) => {
      const at = new Map<number, { arr: number, dep: number }>()
      for (const [row, i] of common(rows, t.pattern.stops.map(s => s.stop_id))) {
        const s = t.pattern.stops[i]!
        at.set(row, { arr: t.start_time + s.arrival, dep: t.start_time + s.departure })
      }
      return at
    })
    const waits = new Set(placed.flatMap(at => [...at].filter(([, x]) => x.arr !== x.dep).map(([row]) => row)))
    const signs = list.map(t => fileName(t.headsign, text))
    const same = new Set(signs).size === 1
    const pad = waits.size > 0 ? [''] : []
    const way = direction === 0 ? word(lang, 'out') : direction === 1 ? word(lang, 'back') : ''
    const head: Cell[][] = [
      [word(lang, 'route'), route],
      [word(lang, 'direction'), way],
      [word(lang, 'days'), days],
      [word(lang, 'headsign'), same ? signs[0]! : ''],
      [],
      [word(lang, 'stop'), ...(waits.size > 0 ? [word(lang, 'arrDep')] : []), ...list.map((_, i) => i + 1)],
      ...(same ? [] : [[word(lang, 'headsign'), ...pad, ...signs]]),
    ]
    const body = rows.flatMap((id, row): Cell[][] => {
      const name = stopNames.get(id) ?? ''
      const line = (at: 'arr' | 'dep') => placed.map(p => (p.has(row) ? fileTime(p.get(row)![at]) : 'レ'))
      return waits.has(row)
        ? [[name, word(lang, 'arr'), ...line('arr')], [name, word(lang, 'dep'), ...line('dep')]]
        : [[name, ...pad, ...line('dep')]]
    })
    return { name: [route, way, days].filter(Boolean).join(' '), rows: [...head, ...body], heads: [0, 1, 2, 3, 5], widths: [24, ...(waits.size > 0 ? [8] : [])] }
  }

  return sheetNames([
    howTo(lang),
    ...out,
    stopSheet(lang, stops.map((s) => {
      const n = (s.name ?? {}) as Record<string, string>
      return [stopNames.get(s.id)!, n[KANA] ?? '', n.en ?? '', s.coordinates?.[1] ?? null, s.coordinates?.[0] ?? null, s.id]
    })),
    daySheet(lang, kinds.list),
    dateSheet(lang, kinds.list),
  ])
}

/** Stops and signs are compared by their Japanese name. */
const fileName = (name: unknown, text: (v: unknown) => string) => ((name ?? {}) as Record<string, string>).ja || text(name)

/** Empty sheets, with one filled in as an example (which is never read). */
export function emptyTemplate(lang: Lang): TemplateSheet[] {
  const ja = lang === 'ja'
  const [weekday, weekend] = ja ? ['平日', '土日祝'] : ['Weekdays', 'Weekends and holidays']
  const kinds: DocDay[] = [{ key: 'a', name: weekday, weekdays: 31, holidays: 'skip' }, { key: 'b', name: weekend, weekdays: 96, holidays: 'also' }]
  const empty = (days: string): TemplateSheet => ({
    name: days,
    rows: [[word(lang, 'route'), ''], [word(lang, 'direction'), ''], [word(lang, 'days'), days], [word(lang, 'headsign'), ''], [], [word(lang, 'stop'), 1, 2, 3]],
    heads: [0, 1, 2, 3, 5],
    widths: [24],
  })
  const example: TemplateSheet = {
    name: word(lang, 'example'),
    rows: [[word(lang, 'example')], ...exampleRows(lang)],
    heads: [0, 1, 2, 3, 4, 6],
    widths: [24],
  }
  return sheetNames([howTo(lang), example, empty(weekday), empty(weekend), stopSheet(lang, []), daySheet(lang, kinds), dateSheet(lang, [])])
}

function howTo(lang: Lang): TemplateSheet {
  const lines = lang === 'ja'
    ? [
        '路線・方向・運行日ごとに、1枚のシートを使います。足りないときは、シートをコピーしてください。',
        '停留所を縦に、便を横に並べます。便は、列をいくつでも増やせます。',
        '止まらない停留所は「レ」にするか、空けておきます。',
        '着く時刻と出る時刻が違うときは、同じ停留所を2行に分け、停留所の右に「着発」の列を作って「着」「発」と書きます。',
        '夜12時を過ぎる便は、24:10 のように書けます。',
        '「停留所」のシートの ID は、そのままにしてください。新しい停留所の ID は空けておきます。',
        'いまある停留所の名前や場所は、このファイルでは変わりません。Buspilot の「停留所」の画面で直してください。',
        '「運行日」のシートで、走る曜日に ○ をつけます。走らない曜日は空けておきます。',
        '「運休・臨時」のシートに、お盆や年末年始などの日付を入れます。運行日を空けておくと、すべての運行日に使われます。',
      ]
    : [
        'Use one sheet for each route, direction and kind of day. Copy a sheet if you need more.',
        'Stops go down, trips go across. Add as many columns as you need.',
        'Where a trip does not stop, write レ or leave the cell empty.',
        'If a bus arrives and leaves at different times, write the stop in two rows, with "arr." and "dep." in a column "Arr./dep." beside the stops.',
        'After midnight you can write 24:10.',
        'Leave the IDs on the sheet of stops as they are. New stops have no ID.',
        'Names and places of existing stops do not change with this file. Change them in Buspilot, on the page "Stops".',
        'On the sheet of running days, mark the weekdays with ○ and leave the others empty.',
        'Add closed or extra days, such as the New Year holidays, on the last sheet. Without a kind of day they apply to all.',
      ]
  return { name: word(lang, 'howTo'), rows: [[word(lang, 'howTo')], ...lines.map(l => [l])], heads: [0], widths: [110] }
}

function stopSheet(lang: Lang, rows: Cell[][]): TemplateSheet {
  return {
    name: word(lang, 'stop'),
    rows: [[word(lang, 'stop'), ...(['reading', 'english', 'lat', 'lng', 'id'] as const).map(w => word(lang, w))], ...rows],
    heads: [0],
    widths: [24, 24, 24, 12, 12, 38],
  }
}

function daySheet(lang: Lang, kinds: readonly DocDay[]): TemplateSheet {
  return {
    name: word(lang, 'days'),
    rows: [
      [word(lang, 'days'), ...FILE_WORDS[lang].week, word(lang, 'holidays')],
      ...kinds.map((k): Cell[] => [k.name, ...[0, 1, 2, 3, 4, 5, 6].map(i => ((k.weekdays ?? 0) & (1 << i) ? '○' : '')), word(lang, k.holidays)]),
    ],
    heads: [0],
    widths: [28, 6, 6, 6, 6, 6, 6, 6, 18],
  }
}

function dateSheet(lang: Lang, kinds: readonly DocDay[]): TemplateSheet {
  const ja = lang === 'ja'
  const rows = kinds.flatMap(k => (['closed', 'extra'] as const).flatMap(w => (k[w] ?? []).map((d): Cell[] => [k.name, word(lang, w), d.from, d.to, (d as { reason?: string }).reason ?? ''])))
  const usual = ja ? ['お盆', '年末年始'] : ['Obon', 'New Year holidays']
  const missing = usual.filter(u => !rows.some(r => nameKey(String(r[4])).includes(nameKey(u))))
  return {
    name: ja ? '運休・臨時' : 'Closed and extra days',
    rows: [[word(lang, 'days'), ...(['kind', 'from', 'to', 'reason'] as const).map(w => word(lang, w))], ...rows, ...missing.map((u): Cell[] => ['', word(lang, 'closed'), '', '', u])],
    heads: [0],
    widths: [28, 10, 14, 14, 24],
  }
}

/** Names as Excel takes them: at most 31 characters, none twice, without some signs. */
function sheetNames(sheets: TemplateSheet[]): TemplateSheet[] {
  const used = new Set<string>()
  return sheets.map((s) => {
    const clean = [...s.name.replace(/[[\]:*?/\\]/g, ' ').replace(/^'+|'+$/g, '').trim()]
    let name = clean.slice(0, 28).join('') || '1'
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${clean.slice(0, 24).join('')} ${n}`
    used.add(name.toLowerCase())
    return { ...s, name }
  })
}
