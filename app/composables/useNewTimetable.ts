// One new timetable (office#217): the document, what the server says it would
// change, and what the page needs to name things.
import type { Database, Json } from '~/types/database.types'
import type { CalendarRow, TripRow } from '~/composables/useScheduleData'
import type { LinePattern, ReadyPreview, TimetableDoc, TimetablePreview } from '~/utils/newTimetable'

const COLUMNS = 'id, status, name, valid_from, valid_until, content, answers, updated_at'
export interface NewTimetable {
  id: string
  status: 'open' | 'applied' | 'taken_back' | 'discarded'
  name: string | null
  valid_from: string | null
  valid_until: string | null
  content: TimetableDoc
  answers: Json
  updated_at: string
}
interface ShiftLabel { id: string, userId: string | null, days: number | null, date: string | null, from: string, to: string }
/** A shift that would have a trip less, with that trip. */
export interface ShiftLoss { shift: ShiftLabel | null, date: string | null, start: number | null, routeId: string | null }

export function useNewTimetable(id: () => string) {
  const supabase = useSupabaseClient<Database>()
  const op = useOperator()
  const { loadSchedule } = useScheduleData()
  const { loadHolidays } = useNationalHolidays()
  const staffNames = useStaffNames()

  const draft = shallowRef<NewTimetable | null>(null)
  const preview = shallowRef<TimetablePreview | null>(null)
  const oldTrips = shallowRef<Map<string, TripRow>>(new Map())
  const calendars = shallowRef<Map<string, CalendarRow>>(new Map())
  const published = ref(false)
  const withoutLine = shallowRef<TimetableDoc['routes']>([])
  const losses = shallowRef<ShiftLoss[]>([])
  const loaded = ref(false)
  let shownFor = ''

  const { loading, error, reload, refresh } = useOperatorLoader(async (operatorId, isStale) => {
    const wanted = id()
    // Never another operator's, also when the read fails.
    if (shownFor !== `${operatorId} ${wanted}`) {
      draft.value = null
      preview.value = null
      loaded.value = false
      shownFor = `${operatorId} ${wanted}`
    }
    const [d, pub] = await Promise.all([
      supabase.from('timetable_draft').select(COLUMNS).eq('id', wanted).eq('operator_id', operatorId).maybeSingle(),
      supabase.from('gtfs_publication').select('enabled').eq('operator_id', operatorId).maybeSingle(),
      loadHolidays(),
    ])
    if (isStale()) return
    if (d.error) throw d.error
    if (pub.error) throw pub.error
    const row = d.data as unknown as NewTimetable | null
    let next: TimetablePreview | null = null
    if (row?.status === 'open') {
      const p = await supabase.rpc('preview_timetable_draft', { p_id: row.id })
      if (isStale()) return
      if (p.error) throw p.error
      next = p.data as unknown as TimetablePreview
    }
    const details = isReady(next) && row ? await readDetails(operatorId, row.content, next, isStale) : null
    if (isStale()) return
    published.value = !!pub.data?.enabled
    if (details) {
      oldTrips.value = new Map(details.schedule.trips.map(x => [x.id, x]))
      calendars.value = new Map(details.schedule.calendars.map(c => [c.id, c]))
    }
    withoutLine.value = details?.withoutLine ?? []
    losses.value = details?.losses ?? []
    draft.value = row
    preview.value = next
    loaded.value = true
  }, { backOnline: 'ifEmpty' })

  async function readDetails(operatorId: string, doc: TimetableDoc, p: ReadyPreview, isStale: () => boolean) {
    const routeIds = p.routes.flatMap(r => (r.route_id ? [r.route_id] : []))
    const weeklyIds = [...new Set([...p.shifts.without_replacement.map(x => x.weekly_shift_id), ...p.shifts.lost.map(x => x.weekly_shift_id)].filter(x => x !== null))]
    const lostByHand = p.shifts.by_hand.filter(x => x.trip === null)
    const plannedIds = [...new Set([...lostByHand.map(x => x.planned_shift_id), ...p.shifts.lost.map(x => x.planned_shift_id)].filter(x => x !== null))]
    const [schedule, patterns, weekly, planned] = await Promise.all([
      loadSchedule(operatorId),
      inChunks(routeIds, ids => fetchAllPages<{ route_id: string, shape_id: string | null, pattern_stop: { stop_id: string, stop_sequence: number }[] }>((a, b) => supabase
        .from('trip_pattern')
        .select('route_id, shape_id, pattern_stop(stop_id, stop_sequence)')
        .in('route_id', ids)
        .not('shape_id', 'is', null)
        .order('id')
        .range(a, b) as unknown as PromiseLike<{ data: { route_id: string, shape_id: string | null, pattern_stop: { stop_id: string, stop_sequence: number }[] }[] | null, error: unknown }>)),
      inChunks(weeklyIds, ids => fetchAllPages<{ id: string, user_id: string | null, weekdays: number, start_time: number, end_time: number }>((a, b) => supabase
        .from('weekly_shift').select('id, user_id, weekdays, start_time, end_time').in('id', ids).order('id').range(a, b))),
      inChunks(plannedIds, ids => fetchAllPages<{ id: string, user_id: string | null, service_date: string, starts_at: string, ends_at: string }>((a, b) => supabase
        .from('planned_shift').select('id, user_id, service_date, starts_at, ends_at').in('id', ids).order('id').range(a, b))),
      // Not for Buspilot support: the staff list stays closed to it.
      weeklyIds.length + plannedIds.length > 0 && !op.supportUntil.value ? staffNames.load(operatorId, isStale, { pastStaff: false }) : null,
    ])
    const lines: LinePattern[] = patterns.map(x => ({
      route_id: x.route_id,
      shape_id: x.shape_id,
      stops: [...x.pattern_stop].sort((a, b) => a.stop_sequence - b.stop_sequence).map(s => s.stop_id),
    }))
    const shifts = new Map<string, ShiftLabel>([
      ...weekly.map((w): [string, ShiftLabel] => [w.id, { id: w.id, userId: w.user_id, days: w.weekdays, date: null, from: formatTimeOfDay(w.start_time), to: formatTimeOfDay(w.end_time) }]),
      ...planned.map((s): [string, ShiftLabel] => [s.id, { id: s.id, userId: s.user_id, days: null, date: s.service_date, from: formatClock(s.starts_at, op.timezone.value), to: formatClock(s.ends_at, op.timezone.value) }]),
    ])
    const ending = new Map(p.ending.map(e => [e.trip_id, e]))
    const loss = (shiftId: string | null, date: string | null, trip: { start_time: number | null, route_id: string | null } | undefined): ShiftLoss =>
      ({ shift: shifts.get(shiftId ?? '') ?? null, date, start: trip?.start_time ?? null, routeId: trip?.route_id ?? null })
    return {
      schedule,
      withoutLine: routesWithoutLine(doc, p, lines),
      losses: [
        ...p.shifts.without_replacement.map(x => loss(x.weekly_shift_id, null, ending.get(x.trip_id))),
        ...lostByHand.map(x => loss(x.planned_shift_id, x.service_date, ending.get(x.trip_id))),
        ...p.shifts.lost.map(x => loss(x.weekly_shift_id ?? x.planned_shift_id, x.service_date, x)),
      ],
    }
  }

  /**
   * Saves dates, answers or the timetable itself, only as long as nobody else changed the timetable
   * since it was read. False: somebody did.
   */
  async function save(values: { valid_from?: string, valid_until?: string, answers?: NonNullable<Json>, content?: TimetableDoc }): Promise<boolean> {
    const d = draft.value
    if (!d) return false
    const { data, error: err } = await supabase.from('timetable_draft').update(values as Database['public']['Tables']['timetable_draft']['Update'])
      .eq('id', d.id).eq('status', 'open').eq('updated_at', d.updated_at).select('id')
    if (err) throw err
    return (data?.length ?? 0) > 0
  }

  return { draft, preview, oldTrips, calendars, published, withoutLine, losses, loaded, loading, error, reload, refresh, save, staffNames }
}
