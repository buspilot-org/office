// The shift log (server#29): who drove which vehicle and trips, crew,
// check-in and check-out, handovers, checklist records. Personal data about
// employees: owners and editors only (RLS), never riders.
import { pickText } from './i18nText'
import { dateInTimeZone, formatClock, zonedInstant } from './time'

export type EndedHow = 'by_hand' | 'automatic' | 'takeover'
export type CrewRole = 'driver' | 'assistant'

export interface CrewRow {
  user_id: string
  role: CrewRole
  tracking: boolean
  joined_at: string
  left_at: string | null
}

export interface ShiftRow {
  id: string
  vehicle_id: string | null
  vehicle_name: string
  started_at: string
  started_by: string | null
  /** Started on the bus's own screen (server#269); optional for older test rows. */
  bus_screen?: boolean
  ended_at: string | null
  ended_how: EndedHow | null
  ended_by: string | null
  takeover_of: string | null
  tracking_device_id: string | null
  shift_crew: CrewRow[]
}

export interface Answer {
  item_id: string | null
  key: string | null
  label: unknown
  kind: string
  value: unknown
  ok: boolean
}

export interface RecordRow {
  id: string
  checklist_id: string | null
  checklist_name: unknown
  template: string | null
  moment: string
  shift_id: string | null
  vehicle_name: string
  user_id: string | null
  user_name: string | null
  answers: unknown
  passed: boolean
  blocking_failed: boolean
  checked_at: string
  confirmed_by: string | null
  confirmed_at: string | null
  /** Alcohol check only: short (self-declaration) or full (legal record). */
  template_kind: string | null
  /**
   * Short alcohol check: the person's later passing run that cleared this
   * failed one (answered again, server#38). confirmed_by is then that person.
   */
  cleared_by_record_id: string | null
  /**
   * The phone or screen that sent the record. A bus screen's ID starts with
   * "bps-" (server#269): there people pick their name without a PIN, so the
   * named person may not be who answered (office#134).
   */
  device_id: string | null
}

export interface TripLike {
  id: string
  vehicle_id: string | null
  started_at: string | null
  ended_at: string | null
}

/** The answers of a record, in item order; malformed entries are skipped. */
export function readAnswers(value: unknown): Answer[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object' && !Array.isArray(a))
    .map(a => ({
      item_id: typeof a.item_id === 'string' ? a.item_id : null,
      key: typeof a.key === 'string' ? a.key : null,
      label: a.label,
      kind: typeof a.kind === 'string' ? a.kind : 'text',
      value: a.value,
      ok: a.ok !== false,
    }))
}

export interface AnswerLabels {
  yes: string
  no: string
  photo: string
}

/**
 * An answer as text. Choice answers hold the option value; `optionLabel`
 * turns it into the option's label while the checklist still has it.
 */
export function formatAnswer(a: Answer, labels: AnswerLabels, optionLabel?: (itemId: string | null, value: string, key: string | null) => string | null): string {
  const v = a.value
  if (v === null || v === undefined) return ''
  if (a.kind === 'yes_no' && typeof v === 'boolean') return v ? labels.yes : labels.no
  if (a.kind === 'choice' && typeof v === 'string') return optionLabel?.(a.item_id, v, a.key) ?? v
  if (a.kind === 'photo') return typeof v === 'string' && v ? labels.photo : ''
  if (typeof v === 'string' || typeof v === 'number') return String(v)
  return JSON.stringify(v)
}

/**
 * Display names from the records: they keep a copy of the person's name,
 * also for people who are no longer staff (list_staff has the others).
 */
export function namesFromRecords(records: readonly Pick<RecordRow, 'user_id' | 'user_name' | 'checked_at'>[]): Map<string, string> {
  const names = new Map<string, string>()
  // Newest first, so a renamed person shows the current name.
  const sorted = [...records].sort((a, b) => b.checked_at.localeCompare(a.checked_at))
  for (const r of sorted) {
    if (r.user_id && r.user_name?.trim() && !names.has(r.user_id)) names.set(r.user_id, r.user_name.trim())
  }
  return names
}

/** Trips the shift's vehicle started while the shift was open. */
export function tripsInShift<T extends TripLike>(shift: Pick<ShiftRow, 'vehicle_id' | 'started_at' | 'ended_at'>, trips: readonly T[], now: Date = new Date()): T[] {
  if (!shift.vehicle_id) return []
  const from = new Date(shift.started_at).getTime()
  const to = shift.ended_at ? new Date(shift.ended_at).getTime() : now.getTime()
  return trips
    .filter(t => t.vehicle_id === shift.vehicle_id && t.started_at)
    .filter((t) => {
      const at = new Date(t.started_at!).getTime()
      return at >= from && at <= to
    })
    .sort((a, b) => a.started_at!.localeCompare(b.started_at!))
}

/**
 * A failed short alcohol check the person cleared by answering again
 * (server#38). Also when the clearing run was deleted since: nobody else
 * confirms their own failed check, so confirmed_by = the person means this.
 */
export function answeredAgain(r: Pick<RecordRow, 'cleared_by_record_id' | 'blocking_failed' | 'confirmed_by' | 'user_id'>): boolean {
  return !!r.cleared_by_record_id || (r.blocking_failed && !!r.confirmed_by && r.confirmed_by === r.user_id)
}

/**
 * A failed short shift-start alcohol check the person can still clear by
 * answering again: it failed on the "no alcohol" question only (not on a
 * reading), as the server checks (submit_checklist, server#38).
 */
export function canAnswerAgain(r: Pick<RecordRow, 'template' | 'template_kind' | 'moment' | 'blocking_failed' | 'confirmed_at' | 'answers'>): boolean {
  if (r.template !== 'alcohol_check' || r.template_kind !== 'short' || r.moment !== 'shift_start') return false
  if (!r.blocking_failed || r.confirmed_at) return false
  const failed = readAnswers(r.answers).filter(a => !a.ok)
  return failed.length > 0 && failed.every(a => a.key === 'no_alcohol')
}

/** The ID prefix of a bus screen's device (server#269, bus_screen.device_id). */
export const BUS_SCREEN_DEVICE_PREFIX = 'bps-'

/**
 * The record was answered on a bus screen (office#134). Read from the
 * device, not the shift: a check answered there before the shift started,
 * or one that failed so no shift started, has no shift or not that one.
 */
export function recordOnBusScreen(r: Pick<RecordRow, 'device_id'>): boolean {
  return !!r.device_id?.startsWith(BUS_SCREEN_DEVICE_PREFIX)
}

/** Failed checks nobody has confirmed yet: shown separately, so a routine look does not miss one. */
export function awaitingConfirmation<T extends Pick<RecordRow, 'passed' | 'confirmed_at'>>(records: readonly T[]): T[] {
  return records.filter(r => !r.passed && !r.confirmed_at)
}

/** The crew sorted driver first, then by joining time. */
export function sortedCrew(crew: readonly CrewRow[]): CrewRow[] {
  return [...crew].sort((a, b) => (a.role === b.role ? a.joined_at.localeCompare(b.joined_at) : a.role === 'driver' ? -1 : 1))
}

/** "2026-11-29 07:40" in the operator's time zone. */
export function formatDateTime(iso: string | null, timeZone: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  return `${dateInTimeZone(d, timeZone)} ${formatClock(d, timeZone)}`
}

/** The instants of a range of local dates (YYYY-MM-DD, both included). */
export function dateRange(from: string, to: string, timeZone: string): { start: string, end: string } {
  return {
    start: zonedInstant(from, 0, timeZone).toISOString(),
    end: zonedInstant(to, 24 * 3600, timeZone).toISOString(),
  }
}

/** The local date `days` before `date` (YYYY-MM-DD). */
export function daysBefore(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10)
}

// CSV ------------------------------------------------------------------------

/**
 * One CSV field. Quotes when needed, and defuses values a spreadsheet would
 * run as a formula (=, +, -, @, tab, CR at the start), since names and notes
 * are typed by staff.
 */
export function csvField(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return ''
  let s = String(value)
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV text (CRLF line ends, as Excel expects). */
export function toCsv(rows: readonly (readonly (string | number | boolean | null | undefined)[])[]): string {
  return rows.map(r => r.map(csvField).join(',')).join('\r\n') + '\r\n'
}

export interface CsvContext {
  timeZone: string
  locale: string
  languages: readonly string[]
  /** A person's name for a user id (or a stand-in label). */
  name: (userId: string | null) => string
  /** Header and value labels in the UI language. */
  t: (key: string) => string
  answer: AnswerLabels
  optionLabel?: (itemId: string | null, value: string, key: string | null) => string | null
}

const TIME_COLUMNS = new Set(['startedAt', 'endedAt', 'checkedAt', 'confirmedAt'])

/** A header; time columns name the time zone they are in. */
function csvHeader(key: string, ctx: CsvContext): string {
  const label = ctx.t(`csv.${key}`)
  return TIME_COLUMNS.has(key) ? `${label} (${ctx.timeZone})` : label
}

/** One row per shift. */
export function shiftsCsv(shifts: readonly ShiftRow[], trips: readonly (TripLike & { label: string })[], ctx: CsvContext): string {
  // Names are the people's own and may change, and two people may share one;
  // the IDs never do (server#202), so each name column has an ID column
  // (office#109).
  const header = ['vehicle', 'startedAt', 'endedAt', 'endedHow', 'driver', 'driverId', 'busScreen', 'assistants', 'assistantIds', 'tracking', 'trips', 'handover', 'handoverId'].map(k => csvHeader(k, ctx))
  // Who handed a shift's vehicle over: its last driver to join (the driver
  // may change during a shift), else who started it.
  const driverOf = (s: ShiftRow) => sortedCrew(s.shift_crew).filter(c => c.role === 'driver').at(-1)?.user_id ?? s.started_by ?? null
  const rows = shifts.map((s) => {
    const crew = sortedCrew(s.shift_crew)
    const driverCrew = crew.filter(c => c.role === 'driver')
    const assistantCrew = crew.filter(c => c.role === 'assistant')
    // Who handed the vehicle over, when that shift is in the period.
    const handedOver = s.takeover_of ? shifts.find(x => x.id === s.takeover_of) : undefined
    const handoverId = handedOver ? driverOf(handedOver) : null
    return [
      s.vehicle_name,
      formatDateTime(s.started_at, ctx.timeZone),
      formatDateTime(s.ended_at, ctx.timeZone),
      s.ended_how ? ctx.t(`endedHow.${s.ended_how}`) : ctx.t('shifts.open'),
      driverCrew.map(c => ctx.name(c.user_id)).join(' / '),
      driverCrew.map(c => c.user_id).join(' / '),
      // Started on a bus screen: picked by name, without a PIN (office#134).
      s.bus_screen ? ctx.t('csv.yes') : ctx.t('csv.no'),
      assistantCrew.map(c => ctx.name(c.user_id)).join(' / '),
      assistantCrew.map(c => c.user_id).join(' / '),
      crew.some(c => c.tracking) || s.tracking_device_id ? ctx.t('csv.yes') : ctx.t('csv.no'),
      tripsInShift(s, trips).map(t => t.label).join(' / '),
      // The earlier shift may lie before the period: then say so plainly
      // (and no ID).
      s.takeover_of ? (handedOver ? ctx.name(handoverId) : ctx.t('shifts.tookOver')) : '',
      handoverId ?? '',
    ]
  })
  return toCsv([header, ...rows])
}

/**
 * One row per checklist record, one column per question (by key for
 * template items, else by label), so an alcohol check export has the fields
 * an inspection asks for side by side.
 */
export function recordsCsv(records: readonly RecordRow[], ctx: CsvContext): string {
  const columns: { id: string, label: string }[] = []
  const columnOf = (a: Answer) => a.key ?? `label:${pickText(a.label, ctx.locale, ctx.languages)}`
  for (const r of records) {
    for (const a of readAnswers(r.answers)) {
      const id = columnOf(a)
      if (!columns.some(c => c.id === id)) columns.push({ id, label: pickText(a.label, ctx.locale, ctx.languages) })
    }
  }
  const header = [
    // The name as it was at the check (the record's copy), and the person's
    // ID, which never changes (server#202); the same for who confirmed
    // (office#109).
    ...['checkedAt', 'checklist', 'moment', 'vehicle', 'person', 'personId', 'busScreenAnswered', 'result', 'failedItems', 'confirmedBy', 'confirmedById', 'confirmedAt'].map(k => csvHeader(k, ctx)),
    ...columns.map(c => c.label),
  ]
  const rows = records.map((r) => {
    const answers = readAnswers(r.answers)
    const byColumn = new Map(answers.map(a => [columnOf(a), a]))
    return [
      formatDateTime(r.checked_at, ctx.timeZone),
      pickText(r.checklist_name, ctx.locale, ctx.languages),
      ctx.t(`moment.${r.moment}`),
      r.vehicle_name,
      r.user_name ?? ctx.name(r.user_id),
      r.user_id ?? '',
      // Answered on a bus screen: the name was picked there without a PIN (office#134).
      recordOnBusScreen(r) ? ctx.t('csv.yes') : ctx.t('csv.no'),
      r.passed ? ctx.t('checks.passed') : ctx.t('checks.failed'),
      answers.filter(a => !a.ok).map(a => pickText(a.label, ctx.locale, ctx.languages)).join(' / '),
      answeredAgain(r) ? ctx.t('checks.answeredAgainCsv') : r.confirmed_by ? ctx.name(r.confirmed_by) : '',
      // Answered again: the person who cleared it (themselves).
      r.confirmed_by ?? '',
      formatDateTime(r.confirmed_at, ctx.timeZone),
      ...columns.map((c) => {
        const a = byColumn.get(c.id)
        if (!a) return ''
        // Numbers stay numbers (no formula guard, so -0.1 is not shown as '-0.1).
        return a.kind === 'number' && typeof a.value === 'number' ? a.value : formatAnswer(a, ctx.answer, ctx.optionLabel)
      }),
    ]
  })
  return toCsv([header, ...rows])
}
