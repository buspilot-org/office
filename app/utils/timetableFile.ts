// Reading a timetable from Excel or CSV (office#216): sheets as rows of cells
// in, the document of a `timetable_draft` out. What each sheet holds is seen
// from its headings, not from its name, so a CSV file per sheet works too.
// What can't be read is named with its place; the server checks the rest.
import type { DocDay, DocRoute, DocStop, DocStopTime, DocTrip, TimetableDoc } from './newTimetable'
import type { I18nText } from './i18nText'
import { documentTime } from './newTimetable'

export type Cell = string | number | boolean | Date | null
/** `broken`: cells whose value the file doesn't hold (an error such as #REF!, a formula never worked out). `hidden`: not shown in Excel. */
export interface FileSheet { name: string, rows: Cell[][], broken?: { row: number, column: number, value: string }[], hidden?: boolean }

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

const shown = (c: Cell | undefined) => (c instanceof Date && !Number.isNaN(c.getTime()) ? c.toISOString().slice(0, 10) : textOf(c))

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
  // Two digits after a point: "8.3" may be 8:30, kept as a number.
  const m = /^(\d{1,2})\s*時\s*(\d{1,2})\s*分?$/.exec(s) ?? /^(\d{1,2})\s*[.,;:]\s*(\d{2})$/.exec(s) ?? /^(\d{1,2})\s*時()$/.exec(s) ?? /^(\d{1,2})(\d{2})$/.exec(s)
  const t = m ? `${Number(m[1])}:${(m[2] || '0').padStart(2, '0')}` : null
  return t && documentTime(t) !== null ? t : s.slice(0, 20)
}

const hasTime = (c: Cell | undefined) => documentTime(cellTime(c) ?? '') !== null
/** Certainly a time: 830 may also be a number. */
const isClock = (c: Cell | undefined) => hasTime(c) && !/^\d+$/.test(norm(c))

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

/** The example of the template, below its heading. */
export const exampleRows = (lang: 'ja' | 'en'): Cell[][] => {
  const ja = lang === 'ja'
  const w = FILE_WORDS[lang]
  return [
    [w.route[0], ja ? '本線' : 'Main line'],
    [w.direction[0], w.out[0]],
    [w.days[0], ja ? '平日' : 'Weekdays'],
    [w.headsign[0], ja ? '市民病院' : 'City Hospital'],
    [],
    [w.stop[0], 1, 2, 3],
    ...(ja ? ['駅前', '図書館前', '市民病院'] : ['Station', 'Library', 'City Hospital']).map((s, i): Cell[] => [s, ...[['8:30', '9:00', '9:30'], ['8:36', 'レ', '9:36'], ['8:45', '9:12', '9:45']][i]!]),
  ]
}
const written = (rows: Cell[][]) => rows.map(r => r.filter(filled).map(norm).join('|')).filter(Boolean).join('\n')
const EXAMPLES = new Set((['ja', 'en'] as const).map(l => written(exampleRows(l))))

/** Columns beside the stops that are no trips. */
const NO_TRIP = /^((停留所|バス停|標柱)?(番号|no\.?|id|コード|code|記号)|#|(累計|区間)?(キロ程?|距離)|km|運賃|料金|所要(時間|分)?|分|備考|注|よみがな|ふりがな|フリガナ|読み|英語名?|緯度|経度|のりば|乗り場|stopid|number|distance|fare|minutes|notes?|platform)([(].*[)])?$/
const RUNS = /^([○〇◯◎●⭕o✓✔☑レv1月火水木金土日]|true|はい|有|あり|運行|運行する|yes|y|runs?)$/
const RUNS_NOT = /^([-‐–—ー×✕✖xn0/]|false|いいえ|無|なし|休|休み|運休|運休する|no|nobus|noservice)$/

export type FileProblemCode = 'no_timetable' | 'no_route' | 'no_days' | 'no_stop_name' | 'second_table' | 'unclear_column' | 'third_direction' | 'bad_choice' | 'bad_position' | 'bad_date' | 'bad_cell' | 'stop_renamed' | 'unknown_days' | 'too_many'
/** Something in the file that has to be put right there first. row and column as Excel counts. */
export interface FileProblem { code: FileProblemCode, sheet: string, row?: number, column?: number, value?: string, other?: string }

/** A stop as the sheet of stops gives it. */
interface StopRow { name: string, reading: string, english: string, id: string | null, lat: number | null, lng: number | null, at?: { sheet: string, row: number } }
export interface TimetableFile {
  doc: TimetableDoc
  problems: FileProblem[]
  /** Sheets without anything we know. */
  unread: string[]
  /** Kinds of day whose days are in the file itself, by key. */
  stated: string[]
  /** No day without buses anywhere in the file: お盆 and 年末年始 may be missing. */
  noClosedDays: boolean
  /** Where the sheet of stops has a stop, by key. */
  stopAt: Record<string, { sheet: string, row: number }>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const JAPANESE = /[\u3040-\u30FF\u3400-\u9FFF]/
const HEAD_ROWS = 20
const WEEK = new Set([...FILE_WORDS.ja.week, ...FILE_WORDS.en.week].map(norm))

type SheetKind = 'skip' | 'example' | 'timetable' | 'stops' | 'days' | 'dates' | null
function kindOf(rows: Cell[][]): { kind: SheetKind, head: number } {
  const first = rows.find(r => r.some(filled))?.find(filled)
  if (first === undefined || is(first, 'howTo')) return { kind: 'skip', head: -1 }
  if (norm(first).startsWith('記入例') || is(first, 'example')) return { kind: 'example', head: -1 }
  const top = rows.slice(0, HEAD_ROWS)
  // The stops first: "運行日 | 月" may also stand above a timetable.
  const stops = top.findIndex(r => is(r[0], 'stop'))
  const has = (r: Cell[], w: FileWord) => r.slice(1).some(c => is(c, w))
  if (stops >= 0) {
    // Its own columns also stand in timetables, so the times below decide.
    const own = top[stops]!.map((c, x) => x === 0 || (['reading', 'lat', 'lng', 'id', 'english'] as const).some(w => is(c, w)))
    const list = own.some((o, x) => o && x > 0) && !rows.slice(stops + 1).some(r => r.some((c, x) => !own[x] && isClock(c)))
    return { kind: list ? 'stops' : 'timetable', head: stops }
  }
  for (const [i, r] of top.entries()) {
    if (is(r[0], 'days') && has(r, 'kind') && has(r, 'from')) return { kind: 'dates', head: i }
    if (is(r[0], 'days') && r.slice(1).filter(c => WEEK.has(norm(c)) || is(c, 'holidays')).length > 1) return { kind: 'days', head: i }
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
  const unmarked = new Map<string, DayRule>()
  const dates: { sheet: string, row: number, days: string, kind: 'extra' | 'closed', from: string, to: string, reason: string }[] = []
  const trips: SheetTrip[] = []
  let timetables = 0

  for (const { name: sheet, rows, broken, hidden } of sheets) {
    const { kind, head } = kindOf(rows)
    if (kind === 'skip') continue
    if (kind === 'example') {
      // Filled in or changed: somebody expects it to be read.
      if (!EXAMPLES.has(written(rows.slice(rows.findIndex(r => r.some(filled)) + 1)))) unread.push(sheet)
      continue
    }
    if (kind === null || hidden) {
      unread.push(sheet)
      continue
    }
    for (const b of broken ?? []) problems.push({ code: 'bad_cell', sheet, ...b })
    if (kind === 'stops') readStops(sheet, rows, head)
    else if (kind === 'days') readDays(sheet, rows, head)
    else if (kind === 'dates') readDates(sheet, rows, head)
    else {
      timetables++
      readGrid(sheet, rows, head)
    }
  }

  // Nothing marked: a kind of day that runs on listed dates only, or a row still to be filled in.
  for (const [name, rule] of unmarked) if (dates.some(d => d.kind === 'extra' && nameKey(d.days) === name)) dayRows.set(name, rule)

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
      stopRows.set(nameKey(name), { name, reading: textOf(r[reading]), english: textOf(r[english]), id: UUID.test(given) ? given : null, lat: fine ? at[0] : null, lng: fine ? at[1] : null, at: { sheet, row: head + i + 2 } })
    })
  }

  function readDays(sheet: string, rows: Cell[][], head: number) {
    const cols = [0, 1, 2, 3, 4, 5, 6].map(d => rows[head]!.findIndex((c, i) => i > 0 && [FILE_WORDS.ja.week[d]!, FILE_WORDS.en.week[d]!].some(w => norm(w) === norm(c))))
    const holidays = columnOf(rows[head]!, 'holidays')
    rows.slice(head + 1).forEach((r, i) => {
      const name = textOf(r[0])
      if (!name) return
      const runs = (c: number) => {
        const mark = norm(r[c]).replace(/\uFE0F/g, '')
        if (!mark || RUNS_NOT.test(mark)) return false
        if (!RUNS.test(mark)) problems.push({ code: 'bad_choice', sheet, row: head + i + 2, column: c + 1, value: textOf(r[c]) })
        return true
      }
      const weekdays = cols.reduce((m, c, d) => (c >= 0 && runs(c) ? m | (1 << d) : m), 0)
      const h = holidays < 0 ? undefined : r[holidays]
      const rule = is(h, 'also') ? 'also' : is(h, 'weekday') ? 'weekday' : is(h, 'skip') || !filled(h) ? 'skip' : null
      if (!rule) problems.push({ code: 'bad_choice', sheet, row: head + i + 2, column: holidays + 1, value: textOf(h) })
      ;(weekdays > 0 || rule === 'also' ? dayRows : unmarked).set(nameKey(name), { weekdays, holidays: rule ?? 'skip' })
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
      if (!a || !b || b < a) return void problems.push({ code: 'bad_date', sheet, row, value: shown(!a ? r[from] : r[to]) })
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
    const heading = rows[head]!
    const sideAt = columnOf(heading, 'arrDep')
    // The stops once more, at the right end to read along, or a second table beside the first.
    const again = columnOf(heading, 'stop')
    const unclear = new Set<number>()
    const isTrip = (x: number) => x > 0 && x !== sideAt && !unclear.has(x) && (again < 0 || x < again) && !NO_TRIP.test(norm(heading[x]))
    if (again > 0 && rows.slice(head + 1).some(r => r.slice(again + 1).some(hasTime))) {
      problems.push({ code: 'second_table', sheet, row: head + 1, column: again + 1 })
      return
    }
    // Columns with other text, such as the stops of a table beside this one, and numbers that
    // nothing calls a trip: 101 may be a stop number or 1:01.
    const body = rows.slice(head + 1).filter(r => filled(r[0]) && !is(r[0], 'headsign') && !is(r[0], 'trip') && !/^([※*]|備考|注)/.test(norm(r[0])))
    for (let x = 1; x < Math.max(heading.length, ...body.map(r => r.length)); x++) {
      if (!isTrip(x)) continue
      const cells = body.map(r => r[x]).filter(c => cellTime(c) !== null)
      const times = cells.filter(hasTime).length
      if (cells.length > 0 && (times * 2 < cells.length || (!cells.some(isClock) && !/\d|便|^[a-z]$/.test(norm(heading[x]))))) {
        problems.push({ code: 'unclear_column', sheet, row: head + 1, column: x + 1 })
        unclear.add(x)
      }
    }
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
          if (isTrip(x)) signs[x] = textOf(c)
        })
        continue
      }
      // A note, unless it has times: 注連寺 is a stop.
      if (is(r[0], 'trip') || (/^([※*]|備考|注)/.test(norm(r[0])) && !r.some((c, x) => isTrip(x) && hasTime(c)))) continue
      if (is(r[0], 'stop')) {
        problems.push({ code: 'second_table', sheet, row })
        break
      }
      let label = textOf(r[0])
      let side = sideAt > 0 ? (is(r[sideAt], 'arr') ? 'arr' : is(r[sideAt], 'dep') ? 'dep' : '') : ''
      const suffix = side ? null : /^(.+?)(?:\s+|\s*[(（])(着|発|arr\.?|dep\.?)[)）]?$/i.exec(label)
      if (suffix) {
        label = suffix[1]!.trim()
        side = is(suffix[2]!, 'arr') ? 'arr' : 'dep'
      }
      const times = new Map<number, string>()
      r.forEach((c, x) => {
        const time = isTrip(x) ? cellTime(c) : null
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
  const stopAt: TimetableFile['stopAt'] = {}
  const stops = numbered('s', (label, key): DocStop => {
    const s = stopRows.get(nameKey(label))!
    if (s.at) stopAt[key] = s.at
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
        if (!problems.some(p => p.code === 'third_direction' && p.value === word)) problems.push({ code: 'third_direction', sheet: '', value: word })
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
    stopAt,
  }
}
