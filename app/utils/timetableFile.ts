// Reading a timetable from Excel or CSV (office#216): sheets as rows of cells
// in, the document of a `timetable_draft` out. What each sheet holds is seen
// from its headings, not from its name, so a CSV file per sheet works too.
// What can't be read is named with its place; the server checks the rest.
import type { DocDay, DocRoute, DocStop, DocStopTime, DocTrip, TimetableDoc } from './newTimetable'
import type { I18nText } from './i18nText'
import { documentTime } from './newTimetable'

export type Cell = string | number | boolean | Date | null
export interface FileSheet { name: string, rows: Cell[][] }

/** What the server takes in one timetable (server: timetable_content_problem). */
export const FILE_MAX = { trips: 2000, stops: 2000, routes: 100, days: 50, dates: 1000, stopsPerTrip: 500 } as const

/** The words of the template, in both languages: the first of each is written, all are read. */
export const FILE_WORDS = {
  ja: {
    route: ['路線', '路線名', '系統', '系統名'],
    direction: ['方向'],
    days: ['運行日', '運行日名', '曜日', 'ダイヤ'],
    headsign: ['行き先表示', '行先表示', '行き先', '行先'],
    stop: ['停留所', '停留所名', 'バス停', 'バス停名', '停車地'],
    arrDep: ['着発', '着/発', '着・発', '発着'],
    arr: ['着'],
    dep: ['発'],
    out: ['往路', '行き'],
    back: ['復路', '帰り'],
    reading: ['よみがな', 'ふりがな', 'フリガナ', '読み'],
    english: ['英語名', '英語'],
    lat: ['緯度'],
    lng: ['経度'],
    id: ['ID'],
    week: ['月', '火', '水', '木', '金', '土', '日'],
    holidays: ['祝日', '祝'],
    skip: ['運休', '休み', '運休する'],
    weekday: ['曜日どおり', '曜日通り'],
    also: ['運行', '運行する'],
    kind: ['種類'],
    from: ['から', '開始', '開始日'],
    to: ['まで', '終了', '終了日'],
    reason: ['理由'],
    closed: ['運休', '休み'],
    extra: ['運行', '追加運行', '臨時運行'],
    example: ['記入例'],
    howTo: ['使い方'],
    trip: ['便名', '便', '便番号'],
  },
  en: {
    route: ['Route'],
    direction: ['Direction'],
    days: ['Running days', 'Days'],
    headsign: ['Destination sign', 'Headsign', 'Destination'],
    stop: ['Stop', 'Stops', 'Bus stop'],
    arrDep: ['Arr./dep.', 'Arr/dep'],
    arr: ['arr.', 'arr', 'arrival'],
    dep: ['dep.', 'dep', 'departure'],
    out: ['Outbound'],
    back: ['Inbound', 'Return'],
    reading: ['Reading in kana', 'Kana'],
    english: ['English name', 'English'],
    lat: ['Latitude'],
    lng: ['Longitude'],
    id: ['ID'],
    week: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    holidays: ['National holidays', 'Holidays'],
    skip: ['No bus', 'No service'],
    weekday: ['As on the weekday'],
    also: ['Runs'],
    kind: ['Kind'],
    from: ['From'],
    to: ['Until', 'To'],
    reason: ['Reason'],
    closed: ['No bus', 'No service'],
    extra: ['Runs', 'Extra'],
    example: ['Example'],
    howTo: ['How to use'],
    trip: ['Trip', 'Trip number'],
  },
} as const
export type FileWord = keyof typeof FILE_WORDS['ja']

/** For comparing cells: width, case, spaces and a colon at the end don't count. */
const norm = (c: Cell | undefined) => (c === null || c === undefined || c instanceof Date ? '' : String(c)).normalize('NFKC').replace(/\s/g, '').toLowerCase()
const WORDS = new Map<FileWord, Set<string>>((Object.keys(FILE_WORDS.ja) as FileWord[])
  .map(w => [w, new Set([...FILE_WORDS.ja[w], ...FILE_WORDS.en[w]].map(norm))]))
const is = (c: Cell | undefined, w: FileWord) => WORDS.get(w)!.has(norm(c).replace(/:$/, ''))
const filled = (c: Cell | undefined) => c !== null && c !== undefined && (c instanceof Date || String(c).trim() !== '')
const textOf = (c: Cell | undefined) => (filled(c) && !(c instanceof Date) ? String(c).normalize('NFC').replace(/\s+/g, ' ').trim() : '')

/** A name for comparing: width, case, spaces and small ヶ/ヵ don't count (server: timetable_name_key). */
export const nameKey = (name: string) => name.normalize('NFKC').toLowerCase().replace(/\s/g, '').replace(/ヶ/g, 'ケ').replace(/ヵ/g, 'カ')
/** The name the server compares. */
export function i18nNameKey(name: unknown): string {
  const n = (name && typeof name === 'object' ? name : {}) as I18nText
  return nameKey(n.ja ?? n.en ?? Object.values(n).sort()[0] ?? '')
}

// ---------------------------------------------------------------------------
// Cells

const clock = (seconds: number) => {
  const s = Math.round(seconds)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(s / 3600)}:${two(Math.floor(s % 3600 / 60))}${s % 60 ? `:${two(s % 60)}` : ''}`
}
/** "8:30", with seconds only when there are some; past midnight "24:10". */
export const fileTime = clock

const DAY_MS = 86_400_000
/** Excel's day 0, as the reader gives it: the end of 1899, or 1904 in files from old Macs. */
const DAY_ZERO = [Date.UTC(1899, 11, 31), Date.UTC(1904, 0, 1)]
/** "The bus passes": レ, 通過, lines and arrows. */
const PASSES = /^(レ|通過|\|+|‖|│|┃|↓|⇩|[-‐‑–—―─ー=]+|\.{2,}|…+|・+|×|pass(es)?)$/i

/** The time in a cell, null for none (empty, or the bus passes). What is no time stays as written: the server says so. */
export function cellTime(cell: Cell | undefined): string | null {
  if (!filled(cell)) return null
  if (cell instanceof Date) {
    const zero = DAY_ZERO.find(z => cell.getTime() >= z && cell.getTime() < z + 2 * DAY_MS)
    return zero === undefined ? cell.toISOString().slice(0, 10) : clock((cell.getTime() - zero) / 1000)
  }
  if (typeof cell === 'number') {
    if (cell > 0 && cell < 2 && !Number.isInteger(cell)) return clock(cell * 86_400)
    if (Number.isInteger(cell) && cell >= 100 && cell < 4800 && cell % 100 < 60) return `${Math.floor(cell / 100)}:${String(cell % 100).padStart(2, '0')}`
    return String(cell).slice(0, 20)
  }
  const s = String(cell).normalize('NFKC').trim()
  if (PASSES.test(s)) return null
  if (documentTime(s) !== null) return s
  const m = /^(\d{1,2})\s*[時.,;：]\s*(\d{1,2})\s*分?$/.exec(s) ?? /^(\d{1,2})\s*時()$/.exec(s) ?? /^(\d{1,2})(\d{2})$/.exec(s)
  const t = m ? `${Number(m[1])}:${(m[2] || '0').padStart(2, '0')}` : null
  return t && documentTime(t) !== null ? t : s.slice(0, 20)
}

/** A date in a cell as YYYY-MM-DD, null when it is none. */
export function cellDate(cell: Cell | undefined): string | null {
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) || cell.getUTCFullYear() < 2000 ? null : cell.toISOString().slice(0, 10)
  const m = /^(20\d\d)\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?$/.exec(textOf(cell).normalize('NFKC'))
  if (!m) return null
  const date = `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`
  const d = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(date) ? date : null
}

// ---------------------------------------------------------------------------
// Kinds of day by their name

export type DayRule = Pick<DocDay, 'weekdays' | 'holidays'>
const LETTERS = '月火水木金土日'

/** What a kind of day means by its name ("平日", "土日祝", "月〜金"), null when the name doesn't say it. */
export function daysByName(name: string): DayRule | null {
  const s = nameKey(name).replace(/ダイヤ|運行日?|曜日?/g, '').replace(/祝日/g, '祝').replace(/[・、,/()と]/g, '')
  if (/^(平日?|weekdays?)$/.test(s)) return { weekdays: 31, holidays: 'skip' }
  if (/^(休日?|土休日?|土日休日?|土日祝休日?|weekends?(andholidays)?|weekends?&holidays|holidays?)$/.test(s)) return { weekdays: 96, holidays: 'also' }
  if (/^(毎日?|全日?|daily|everyday)$/.test(s)) return { weekdays: 127, holidays: 'weekday' }
  const range = /^([月火水木金土日])[〜~\-ー]([月火水木金土日])(祝?)$/.exec(s)
  let mask = 0
  if (range) {
    for (let i = LETTERS.indexOf(range[1]!); ; i = (i + 1) % 7) {
      mask |= 1 << i
      if (i === LETTERS.indexOf(range[2]!)) break
    }
  }
  else if (/^[月火水木金土日]*祝?$/.test(s) && s) {
    for (const c of s) if (c !== '祝') mask |= 1 << LETTERS.indexOf(c)
  }
  else {
    return null
  }
  if (s.endsWith('祝')) return { weekdays: mask, holidays: 'also' }
  // Only at weekends: a holiday on a Saturday is still a Saturday.
  return { weekdays: mask, holidays: (mask & 31) === 0 || mask === 127 ? 'weekday' : 'skip' }
}

// ---------------------------------------------------------------------------
// Sheets

export type FileProblemCode = 'no_timetable' | 'no_route' | 'no_days' | 'no_stop_name' | 'second_table' | 'third_direction' | 'bad_choice' | 'bad_position' | 'bad_date' | 'unknown_days' | 'too_many'
/** Something in the file that has to be put right there first. row and column as Excel counts. */
export interface FileProblem { code: FileProblemCode, sheet: string, row?: number, column?: number, value?: string }

/** A stop as the sheet of stops gives it. */
interface StopRow { name: string, reading: string, english: string, id: string | null, lat: number | null, lng: number | null }
export interface TimetableFile {
  doc: TimetableDoc
  problems: FileProblem[]
  /** Sheets without anything we know. */
  unread: string[]
  /** Kinds of day whose days are in the file itself, by key. */
  stated: string[]
  /** No day without buses anywhere in the file: お盆 and 年末年始 may be missing. */
  noClosedDays: boolean
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const JAPANESE = /[\u3040-\u30FF\u3400-\u9FFF]/
const HEAD_ROWS = 20

type SheetKind = 'skip' | 'timetable' | 'stops' | 'days' | 'dates' | null
function kindOf(rows: Cell[][]): { kind: SheetKind, head: number } {
  const first = rows.find(r => r.some(filled))?.find(filled)
  if (first === undefined || is(first, 'howTo') || norm(first).startsWith('記入例') || is(first, 'example')) return { kind: 'skip', head: -1 }
  for (let i = 0; i < Math.min(rows.length, HEAD_ROWS); i++) {
    const r = rows[i]!
    const has = (w: FileWord) => r.slice(1).some(c => is(c, w))
    if (is(r[0], 'stop')) return { kind: has('reading') || has('lat') || has('id') || has('english') ? 'stops' : 'timetable', head: i }
    if (is(r[0], 'days') && has('kind') && has('from')) return { kind: 'dates', head: i }
    if (is(r[0], 'days') && r.slice(1).some(c => norm(c) === '月' || norm(c) === 'mon')) return { kind: 'days', head: i }
  }
  return { kind: null, head: -1 }
}
const columnOf = (head: Cell[], w: FileWord) => head.findIndex((c, i) => i > 0 && is(c, w))

interface SheetTrip { route: string, direction: string, days: string, headsign: string, stops: { label: string, arr: string, dep?: string }[] }

/** The timetable in these sheets. `languages`: the operator's, for names not written in Japanese. */
export function readTimetable(sheets: readonly FileSheet[], languages: readonly string[]): TimetableFile {
  const problems: FileProblem[] = []
  const unread: string[] = []
  const stopRows = new Map<string, StopRow>()
  const dayRows = new Map<string, DayRule>()
  const dates: { sheet: string, row: number, days: string, kind: 'extra' | 'closed', from: string, to: string, reason: string }[] = []
  const trips: SheetTrip[] = []
  let timetables = 0

  for (const { name: sheet, rows } of sheets) {
    const { kind, head } = kindOf(rows)
    if (kind === null) unread.push(sheet)
    else if (kind === 'stops') readStops(sheet, rows, head)
    else if (kind === 'days') readDays(sheet, rows, head)
    else if (kind === 'dates') readDates(sheet, rows, head)
    else if (kind === 'timetable') {
      timetables++
      readGrid(sheet, rows, head)
    }
  }

  function readStops(sheet: string, rows: Cell[][], head: number) {
    const [reading, english, lat, lng, id] = (['reading', 'english', 'lat', 'lng', 'id'] as const).map(w => columnOf(rows[head]!, w)) as [number, number, number, number, number]
    rows.slice(head + 1).forEach((r, i) => {
      const name = textOf(r[0])
      if (!name) return
      const number = (c: number) => (filled(r[c]) ? Number(textOf(r[c]).normalize('NFKC')) : null)
      const at: [number | null, number | null] = [number(lat), number(lng)]
      const none = at[0] === null && at[1] === null
      const fine = at[0] !== null && at[1] !== null && Math.abs(at[0]) <= 90 && Math.abs(at[1]) <= 180
      if (!none && !fine) problems.push({ code: 'bad_position', sheet, row: head + i + 2, value: name })
      const given = textOf(r[id]).toLowerCase()
      stopRows.set(nameKey(name), { name, reading: textOf(r[reading]), english: textOf(r[english]), id: UUID.test(given) ? given : null, lat: fine ? at[0] : null, lng: fine ? at[1] : null })
    })
  }

  function readDays(sheet: string, rows: Cell[][], head: number) {
    const cols = [0, 1, 2, 3, 4, 5, 6].map(d => rows[head]!.findIndex((c, i) => i > 0 && [FILE_WORDS.ja.week[d]!, FILE_WORDS.en.week[d]!].some(w => norm(w) === norm(c))))
    const holidays = columnOf(rows[head]!, 'holidays')
    rows.slice(head + 1).forEach((r, i) => {
      const name = textOf(r[0])
      if (!name) return
      const runs = (c: number) => filled(r[c]) && r[c] !== false && r[c] !== 0 && !/^([-‐–—ー×✕x0]|なし|no)$/.test(norm(r[c]))
      const weekdays = cols.reduce((m, c, d) => (c >= 0 && runs(c) ? m | (1 << d) : m), 0)
      const h = holidays < 0 ? undefined : r[holidays]
      const rule = is(h, 'also') ? 'also' : is(h, 'weekday') ? 'weekday' : is(h, 'skip') || !filled(h) ? 'skip' : null
      if (!rule) problems.push({ code: 'bad_choice', sheet, row: head + i + 2, column: holidays + 1, value: textOf(h) })
      // Nothing marked: the row is there, but says nothing.
      if (weekdays > 0 || rule === 'also') dayRows.set(nameKey(name), { weekdays, holidays: rule ?? 'skip' })
    })
  }

  function readDates(sheet: string, rows: Cell[][], head: number) {
    const [kind, from, to, reason] = (['kind', 'from', 'to', 'reason'] as const).map(w => columnOf(rows[head]!, w)) as [number, number, number, number]
    rows.slice(head + 1).forEach((r, i) => {
      // A row with a reason only is there to be filled in (お盆).
      if (!filled(r[from]) && !filled(r[to])) return
      const row = head + i + 2
      const a = cellDate(r[from])
      const b = filled(r[to]) ? cellDate(r[to]) : a
      if (!a || !b || b < a) return void problems.push({ code: 'bad_date', sheet, row, value: textOf(!a ? r[from] : r[to]) })
      const what = is(r[kind], 'closed') || !filled(r[kind]) ? 'closed' : is(r[kind], 'extra') ? 'extra' : null
      if (!what) return void problems.push({ code: 'bad_choice', sheet, row, column: kind + 1, value: textOf(r[kind]) })
      dates.push({ sheet, row, days: textOf(r[0]), kind: what, from: a, to: b, reason: textOf(r[reason]).slice(0, 200) })
    })
  }

  function readGrid(sheet: string, rows: Cell[][], head: number) {
    const above = (w: FileWord) => {
      const r = rows.slice(0, head).find(x => is(x[0], w))
      return r ? textOf(r.slice(1).find(filled)) : ''
    }
    const [route, direction, days, headsign] = [above('route'), above('direction'), above('days'), above('headsign')]
    const withArrDep = is(rows[head]![1], 'arrDep')
    const firstTrip = withArrDep ? 2 : 1
    const signs: string[] = []
    const columns = new Map<number, SheetTrip['stops']>()
    /** The row before, when its times wait for the departure in the next one. */
    let before = null as { key: string, arr: Map<number, string> } | null

    for (let i = head + 1; i < rows.length; i++) {
      const r = rows[i]!
      if (!r.some(filled)) continue
      const row = i + 1
      if (is(r[0], 'headsign')) {
        r.forEach((c, x) => {
          if (x >= firstTrip) signs[x] = textOf(c)
        })
        continue
      }
      if (is(r[0], 'trip') || /^([※*]|備考|注)/.test(norm(r[0]))) continue
      if (is(r[0], 'stop')) {
        problems.push({ code: 'second_table', sheet, row })
        break
      }
      let label = textOf(r[0])
      let side = withArrDep ? (is(r[1], 'arr') ? 'arr' : is(r[1], 'dep') ? 'dep' : '') : ''
      const suffix = side ? null : /^(.+?)(?:\s+|\s*[(（])(着|発|arr\.?|dep\.?)[)）]?$/i.exec(label)
      if (suffix) {
        label = suffix[1]!.trim()
        side = is(suffix[2]!, 'arr') ? 'arr' : 'dep'
      }
      const times = new Map<number, string>()
      r.forEach((c, x) => {
        const time = x >= firstTrip ? cellTime(c) : null
        if (time !== null) times.set(x, time)
      })
      // Merged cells: the name stands only at the first of its two rows.
      if (!label && side === 'dep' && before) label = before.key
      if (!label) {
        if (times.size > 0) problems.push({ code: 'no_stop_name', sheet, row })
        continue
      }
      const key = nameKey(label)
      const second = before && nameKey(before.key) === key && side !== 'arr' ? before.arr : null
      for (const [x, time] of times) {
        const list = columns.get(x) ?? columns.set(x, []).get(x)!
        if (second?.has(x)) list.at(-1)!.dep = time
        else list.push({ label, arr: time })
      }
      if (!stopRows.has(key) && times.size > 0) stopRows.set(key, { name: label, reading: '', english: '', id: null, lat: null, lng: null })
      before = second || side === 'dep' ? null : { key: label, arr: times }
    }
    if (columns.size === 0) return
    if (!route) problems.push({ code: 'no_route', sheet })
    if (!days) problems.push({ code: 'no_days', sheet })
    if (!route || !days) return
    for (const x of [...columns.keys()].sort((a, b) => a - b)) trips.push({ route, direction, days, headsign: signs[x] || headsign, stops: columns.get(x)! })
  }

  // ---- The document
  const named = (name: string): I18nText => ({ [JAPANESE.test(name) ? 'ja' : languages[0] ?? 'ja']: name })
  const numbered = <T>(prefix: string, make: (label: string, key: string) => T) => {
    const byName = new Map<string, string>()
    const list: T[] = []
    return {
      list,
      key(label: string): string {
        const k = nameKey(label)
        const known = byName.get(k)
        if (known) return known
        const key = `${prefix}${byName.size + 1}`
        byName.set(k, key)
        list.push(make(label, key))
        return key
      },
      find: (label: string) => byName.get(nameKey(label)),
    }
  }
  const stated: string[] = []
  const routes = numbered('r', (label, key): DocRoute => ({ key, name: named(label) }))
  const stops = numbered('s', (label, key): DocStop => {
    const s = stopRows.get(nameKey(label))!
    const name = { ...named(s.name), ...(s.reading && { 'ja-Hrkt': s.reading }), ...(s.english && { en: s.english }) }
    return { key, name, ...(s.id && { stop_id: s.id }), ...(s.lat !== null && { lat: s.lat, lng: s.lng }) }
  })
  const days = numbered('d', (label, key): DocDay => {
    const row = dayRows.get(nameKey(label))
    if (row) stated.push(key)
    const rule = row ?? daysByName(label) ?? { weekdays: null, holidays: 'skip' as const }
    return { key, name: label.slice(0, 200), ...rule, extra: [], closed: [] }
  })
  // 往路 is 0 and 復路 is 1; other words count in their order, per route.
  const directions = new Map<string, Map<string, 0 | 1>>()
  const outBack = (word: string) => (is(word, 'out') ? 0 : is(word, 'back') ? 1 : null)
  function direction(route: string, word: string): 0 | 1 | null {
    if (!word) return null
    const known = outBack(word)
    if (known !== null) return known
    const mine = directions.get(route) ?? directions.set(route, new Map()).get(route)!
    const k = nameKey(word)
    if (!mine.has(k)) {
      const taken = new Set(mine.values())
      for (const t of trips) {
        const other = nameKey(t.route) === route ? outBack(t.direction) : null
        if (t.direction && other !== null) taken.add(other)
      }
      const free = ([0, 1] as const).find(d => !taken.has(d))
      if (free === undefined) {
        problems.push({ code: 'third_direction', sheet: '', value: word })
        return null
      }
      mine.set(k, free)
    }
    return mine.get(k)!
  }
  const docTrips = trips.map((t): DocTrip => ({
    route: routes.key(t.route),
    direction: direction(nameKey(t.route), t.direction),
    days: days.key(t.days),
    headsign: t.headsign ? named(t.headsign) : null,
    stops: t.stops.map((s): DocStopTime => (s.dep && s.dep !== s.arr ? [stops.key(s.label), s.arr, s.dep] : [stops.key(s.label), s.arr])),
  }))
  for (const d of dates) {
    const key = d.days ? days.find(d.days) : null
    // A kind of day that no trip uses is fine, one that nothing knows is not.
    if (key === undefined && !dayRows.has(nameKey(d.days))) problems.push({ code: 'unknown_days', sheet: d.sheet, row: d.row, value: d.days })
    for (const day of days.list) {
      if (key === null || day.key === key) (day[d.kind] ??= []).push({ from: d.from, to: d.to, ...(d.reason && { reason: d.reason }) })
    }
  }
  if (timetables === 0 || (docTrips.length === 0 && problems.length === 0)) problems.push({ code: 'no_timetable', sheet: '' })
  if (docTrips.length > FILE_MAX.trips || stops.list.length > FILE_MAX.stops || routes.list.length > FILE_MAX.routes || days.list.length > FILE_MAX.days
    || docTrips.some(t => t.stops.length > FILE_MAX.stopsPerTrip) || days.list.reduce((n, d) => n + d.extra!.length + d.closed!.length, 0) > FILE_MAX.dates) {
    problems.push({ code: 'too_many', sheet: '' })
  }
  return {
    doc: { version: 1, stops: stops.list, routes: routes.list, days: days.list, trips: docTrips },
    problems,
    unread,
    stated,
    noClosedDays: days.list.every(d => d.closed!.length === 0),
  }
}

// ---------------------------------------------------------------------------
// With what the operator already has

export interface OwnStop { id: string, name: unknown }
export interface OwnRoute { id: string, name: unknown, short_name?: string | null }

/** A label per route that no other has: its name, with the short name or a number where two are called the same. */
export function uniqueLabels<T extends { id: string }>(items: readonly T[], label: (x: T) => string, extra: (x: T) => string | null | undefined = () => null): Map<string, string> {
  const count = new Map<string, number>()
  for (const x of items) count.set(nameKey(label(x)), (count.get(nameKey(label(x))) ?? 0) + 1)
  const used = new Set<string>()
  const out = new Map<string, string>()
  for (const x of items) {
    const base = label(x)
    let name = count.get(nameKey(base))! > 1 && extra(x) ? `${base} (${extra(x)})` : base
    for (let n = 2; used.has(nameKey(name)); n++) name = `${base} (${n})`
    used.add(nameKey(name))
    out.set(x.id, name)
  }
  return out
}

/** The operator's route each route of the file most likely is: the one with the same label or name. */
export function matchRoutes(doc: TimetableDoc, own: readonly OwnRoute[], label: (r: OwnRoute) => string): Record<string, string | null> {
  const labels = uniqueLabels(own, label, r => r.short_name)
  const out: Record<string, string | null> = {}
  const taken = new Set<string>()
  for (const r of doc.routes) {
    const key = i18nNameKey(r.name)
    const byLabel = own.find(o => !taken.has(o.id) && nameKey(labels.get(o.id)!) === key)
    const byName = own.filter(o => !taken.has(o.id) && i18nNameKey(o.name) === key)
    const found = byLabel ?? (byName.length === 1 ? byName[0] : undefined)
    if (found) taken.add(found.id)
    out[r.key] = found?.id ?? null
  }
  return out
}

/**
 * The document as it is saved: routes as chosen, stops by their ID, and the
 * names we already have. A stop name the operator has more than once becomes a
 * stop per direction, because each direction may use another one of them.
 * `headsigns`: those in use, so their translations stay.
 */
export function withOwn(
  file: TimetableFile,
  chosen: Readonly<Record<string, string | null>>,
  own: { routes: readonly OwnRoute[], stops: readonly OwnStop[], headsigns: readonly unknown[] },
): { content: TimetableDoc, answers: Record<string, true> } {
  const { doc } = file
  const stopById = new Map(own.stops.map(s => [s.id, s]))
  const sameName = new Map<string, number>()
  for (const s of own.stops) sameName.set(i18nNameKey(s.name), (sameName.get(i18nNameKey(s.name)) ?? 0) + 1)
  const signs = new Map<string, unknown>()
  for (const h of own.headsigns) for (const v of Object.values((h ?? {}) as I18nText)) if (!signs.has(nameKey(v))) signs.set(nameKey(v), h)

  const stops: DocStop[] = []
  const several = new Set<string>()
  for (const s of doc.stops) {
    const known = s.stop_id ? stopById.get(s.stop_id) : undefined
    if (known) stops.push({ key: s.key, name: known.name, stop_id: known.id })
    // An ID of a stop that is gone, or of another operator: by its name.
    else if ((sameName.get(i18nNameKey(s.name)) ?? 0) > 1) several.add(s.key)
    else stops.push({ ...s, stop_id: undefined })
  }
  const byKey = new Map(doc.stops.map(s => [s.key, s]))
  const split = new Map<string, string>()
  const trips = doc.trips.map(t => ({
    ...t,
    headsign: t.headsign ? signs.get(i18nNameKey(t.headsign)) ?? t.headsign : null,
    stops: t.stops.map(([key, ...times]): DocStopTime => {
      if (!several.has(key)) return [key, ...times] as DocStopTime
      const way = `${key}|${t.route}|${t.direction}`
      let mine = split.get(way)
      if (!mine) {
        split.set(way, mine = `${key}-${split.size + 1}`)
        stops.push({ ...byKey.get(key)!, key: mine, stop_id: undefined })
      }
      return [mine, ...times] as DocStopTime
    }),
  }))
  const routeById = new Map(own.routes.map(r => [r.id, r]))
  const routes = doc.routes.map((r): DocRoute => {
    const mine = routeById.get(chosen[r.key] ?? '')
    return mine ? { key: r.key, name: mine.name, route_id: mine.id } : { key: r.key, name: r.name }
  })
  return {
    content: { ...doc, stops, routes, trips },
    // Said by a person already: the days in the file, "a new route" on the page.
    answers: Object.fromEntries([
      ...doc.days.filter(d => file.stated.includes(d.key)).map((d): [string, true] => [daysQuestion(d), true]),
      ...routes.filter(r => !r.route_id).map((r): [string, true] => [`route_same_name:${r.key}`, true]),
    ]),
  }
}

/** The id of the server's question about a kind of day with an unknown name (server: days_unknown). */
export const daysQuestion = (d: DocDay) => `days_unknown:${d.key}:${d.weekdays ?? ''}:${d.holidays}`
