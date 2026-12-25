// The server's size and row limits (server#98, server#135; server README,
// "Size limits" and "Rows per operator") and plan limits (server#182, office#90),
// and the plain message for an error that one of them caused. The database enforces them; the form fields only
// stop staff before a save would be refused.

/** Characters per field (per language for multilingual names). */
export const TEXT_MAX = {
  /** Operator, route and stop names, trip headsigns: GTFS imports write them too. */
  longName: 500,
  /** Other names, post titles, calendar names, exception reasons, labels. */
  name: 200,
  postBody: 10000,
  /** Stop notes, checklist help. */
  note: 2000,
  /** Vehicle names, route short names. */
  shortName: 100,
  url: 2048,
} as const

/** Rows in one list that a form saves as a whole. */
export const LIST_MAX = {
  stopsPerLiveTrip: 200,
  audiencesPerLiveTrip: 50,
  itemsPerChecklist: 100,
  choicesPerItem: 50,
  tripsPerPlannedShift: 200,
  tripsPerWeeklyShift: 200,
} as const

/** Things limited per operator (key `<thing>_per_operator`). */
export const PER_OPERATOR = [
  'routes', 'stops', 'patterns', 'trips', 'calendars', 'calendar_exceptions', 'shapes', 'audiences',
  'audience_routes', 'checklists', 'checklist_vehicles', 'vehicles', 'vehicle_credentials',
  'driver_vehicles', 'tags', 'links', 'print_sheets', 'vehicle_pauses',
  'shared_phones', 'shared_phone_codes', 'weekly_shifts',
] as const
/** Things limited per operator and local day (key `<thing>_per_day`). */
export const PER_DAY = ['posts', 'invite_codes', 'live_trips', 'route_recordings', 'planned_shifts', 'vehicle_bookings', 'crew_notices'] as const
/** Rows per parent row, each with its own sentence. */
export const PER_PARENT = ['stops_per_pattern', 'stops_per_live_trip', 'audiences_per_live_trip', 'items_per_checklist', 'trips_per_planned_shift', 'trips_per_weekly_shift'] as const

/**
 * Plan limits the server checks (hint `plan:<key>:<limit>`). start_window and
 * started_trip are not entitlements but rules that come with a limited
 * number of days (server#185).
 */
export const PLAN_LIMITS = ['max_vehicles', 'scheduled_routes', 'active_days_per_month', 'start_window', 'started_trip', 'public_api'] as const
/** Plan hints that are a yes/no switch: the server sends `false`. */
const PLAN_SWITCHES: readonly PlanLimitKey[] = ['scheduled_routes', 'started_trip', 'public_api']
export type PlanLimitKey = typeof PLAN_LIMITS[number]

export type LimitThing = typeof PER_OPERATOR[number] | typeof PER_DAY[number]
export type PerParentKey = typeof PER_PARENT[number]

export type LimitProblem
  = | { kind: 'perOperator', thing: LimitThing, max: number }
    | { kind: 'perDay', thing: LimitThing, max: number }
    | { kind: 'perParent', key: PerParentKey, max: number }
    /** Text over a length; max is null for a constraint this list does not know. */
    | { kind: 'tooLong', max: number | null }
    /** Checklist choices: too many, or one too long. */
    | { kind: 'choices', max: number, chars: number }
    /** The operator's plan (limits enforced): limit is the number, null for a feature switch. */
    | { kind: 'plan', key: PlanLimitKey, limit: number | null }
    /** A count limit without a message of its own, or a hint that cannot be read. */
    | { kind: 'generic' }

/** Length limits by check constraint (`<table>_<column>_size`). */
const SIZE_CONSTRAINTS: Record<string, number> = {
  operator_name_size: TEXT_MAX.longName,
  route_name_size: TEXT_MAX.longName,
  stop_name_size: TEXT_MAX.longName,
  trip_headsign_size: TEXT_MAX.longName,
  operator_link_label_size: TEXT_MAX.name,
  audience_name_size: TEXT_MAX.name,
  trip_pattern_name_size: TEXT_MAX.name,
  service_calendar_name_size: TEXT_MAX.name,
  calendar_exception_reason_size: TEXT_MAX.name,
  trip_instance_title_size: TEXT_MAX.name,
  post_title_size: TEXT_MAX.name,
  vehicle_credential_label_size: TEXT_MAX.name,
  invite_code_label_size: TEXT_MAX.name,
  checklist_name_size: TEXT_MAX.name,
  checklist_item_label_size: TEXT_MAX.name,
  tag_tag_uid_size: TEXT_MAX.name,
  post_body_size: TEXT_MAX.postBody,
  stop_notes_size: TEXT_MAX.note,
  checklist_item_help_size: TEXT_MAX.note,
  planned_shift_note_size: TEXT_MAX.note,
  weekly_shift_note_size: TEXT_MAX.note,
  route_short_name_size: TEXT_MAX.shortName,
  vehicle_name_size: TEXT_MAX.shortName,
  operator_link_url_size: TEXT_MAX.url,
}
const CHOICE_CONSTRAINTS = new Set(['checklist_item_options_size', 'checklist_item_expected_size'])

function field(err: object, name: string): string {
  const v = (err as Record<string, unknown>)[name]
  return typeof v === 'string' ? v : ''
}

function fromPlanHint(hint: string): LimitProblem {
  const m = /^plan:([a-z_]+):(\d+|false)$/.exec(hint.trim())
  if (!m || !(PLAN_LIMITS as readonly string[]).includes(m[1]!)) return { kind: 'generic' }
  const key = m[1] as PlanLimitKey
  if (PLAN_SWITCHES.includes(key)) return m[2] === 'false' ? { kind: 'plan', key, limit: null } : { kind: 'generic' }
  if (m[2] === 'false') return { kind: 'generic' }
  // The message says "today, yesterday or tomorrow": only a window of one day.
  if (key === 'start_window' && m[2] !== '1') return { kind: 'generic' }
  const limit = Number(m[2])
  return Number.isSafeInteger(limit) ? { kind: 'plan', key, limit } : { kind: 'generic' }
}

function fromHint(hint: string): LimitProblem {
  if (hint.trim().startsWith('plan:')) return fromPlanHint(hint)
  const m = /^limit:([a-z_]+):(\d+)$/.exec(hint.trim())
  if (!m) return { kind: 'generic' }
  const key = m[1]!
  const max = Number(m[2])
  if (!Number.isSafeInteger(max) || max <= 0) return { kind: 'generic' }
  if ((PER_PARENT as readonly string[]).includes(key)) return { kind: 'perParent', key: key as PerParentKey, max }
  if (key === 'checklist_answer') return { kind: 'tooLong', max }
  const op = /^(.+)_per_operator$/.exec(key)?.[1]
  if (op && (PER_OPERATOR as readonly string[]).includes(op)) return { kind: 'perOperator', thing: op as LimitThing, max }
  const day = /^(.+)_per_day$/.exec(key)?.[1]
  if (day && (PER_DAY as readonly string[]).includes(day)) return { kind: 'perDay', thing: day as LimitThing, max }
  return { kind: 'generic' }
}

/**
 * The limit an error from Supabase (PostgREST or an RPC) ran into, or null
 * when it is not a limit error. Never returns any of the server's text.
 */
export function limitProblem(err: unknown): LimitProblem | null {
  if (!err || typeof err !== 'object') return null
  const code = field(err, 'code')
  const hint = field(err, 'hint')
  if (code === '54000') return fromHint(hint)
  if (code === '22023' && hint.startsWith('limit:')) return fromHint(hint)
  if (code === '23514') {
    // Only the quoted constraint name: details hold the row's values (typed text).
    const constraint = /constraint "([a-z][a-z0-9_]*_size)"/.exec(field(err, 'message'))?.[1]
    if (!constraint) return null
    if (CHOICE_CONSTRAINTS.has(constraint)) return { kind: 'choices', max: LIST_MAX.choicesPerItem, chars: TEXT_MAX.name }
    return { kind: 'tooLong', max: SIZE_CONSTRAINTS[constraint] ?? null }
  }
  return null
}

type Translate = (key: string, params?: Record<string, unknown>) => string

/** The staff message for a limit problem (keys under `limits.` in the locale files). */
export function limitMessage(problem: LimitProblem, t: Translate, locale: string): string {
  const n = (x: number) => new Intl.NumberFormat(locale).format(x)
  switch (problem.kind) {
    case 'perOperator':
      return t('limits.perOperator', { n: n(problem.max), things: t(`limits.things.${problem.thing}`) })
    case 'perDay':
      return t('limits.perDay', { n: n(problem.max), things: t(`limits.things.${problem.thing}`) })
    case 'perParent':
      return t('limits.reduce', { limit: t(`limits.perParent.${problem.key}`, { n: n(problem.max) }) })
    case 'tooLong':
      return problem.max === null ? t('limits.tooLongUnknown') : t('limits.tooLong', { n: n(problem.max) })
    case 'choices':
      return t('limits.reduce', { limit: t('limits.choices', { n: n(problem.max), chars: n(problem.chars) }) })
    case 'plan':
      return t(`limits.plan.${problem.key}`, { n: n(problem.limit ?? 0) })
    case 'generic':
      return t('limits.generic')
  }
}
