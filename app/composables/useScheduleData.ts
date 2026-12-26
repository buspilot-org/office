import type { Database } from '~/types/database.types'
import { fetchAllPages } from '~/utils/paging'

type T = Database['public']['Tables']
export type CalendarRow = T['service_calendar']['Row'] & { calendar_exception: T['calendar_exception']['Row'][] }
export type PatternRow = Pick<T['trip_pattern']['Row'], 'id' | 'name' | 'route_id' | 'direction' | 'shape_id' | 'archived_at' | 'valid_from' | 'valid_until'> & {
  route: Pick<T['route']['Row'], 'id' | 'name' | 'short_name' | 'color' | 'text_color'> | null
}
export type TripRow = T['trip']['Row']

/** Patterns (with their route), trips and calendars (with exceptions) of an operator. */
export function useScheduleData() {
  const supabase = useSupabaseClient<Database>()

  /**
   * Kept between pages (office#117, utils/referenceCache): Today and the
   * schedule page share one read. Do not change what it returns.
   */
  function loadSchedule(operatorId: string) {
    return cachedReference(operatorId, 'schedule', () => readSchedule(operatorId))
  }

  async function readSchedule(operatorId: string) {
    const [patterns, trips, calendars] = await Promise.all([
      supabase
        .from('trip_pattern')
        .select('id, name, route_id, direction, shape_id, archived_at, valid_from, valid_until, route(id, name, short_name, color, text_color)')
        .eq('operator_id', operatorId)
        .order('name'),
      // The usual vehicle of a trip is for staff only: read through the staff
      // view (buspilot-org/server#87), never `select *` on trip. Paged:
      // PostgREST returns at most 1000 rows (office#116).
      fetchAllPages<TripRow>((from, to) => supabase
        .from('staff_trip')
        .select('*')
        .eq('operator_id', operatorId)
        .order('start_time')
        .order('id')
        .range(from, to) as unknown as PromiseLike<{ data: TripRow[] | null, error: unknown }>),
      supabase
        .from('service_calendar')
        .select('*, calendar_exception(*)')
        .eq('operator_id', operatorId)
        .order('name'),
    ])
    if (patterns.error) throw patterns.error
    if (calendars.error) throw calendars.error
    return {
      patterns: patterns.data as unknown as PatternRow[],
      trips: trips.rows,
      calendars: (calendars.data as unknown as CalendarRow[]).map(c => ({
        ...c,
        calendar_exception: [...c.calendar_exception].sort((a, b) => a.start_date.localeCompare(b.start_date)),
      })),
    }
  }

  /**
   * The operator's calendars that run on a date, asked from the server
   * (`service_days()`: weekdays, validity, exceptions and national holidays,
   * as the scheduler decides).
   */
  async function calendarsRunningOn(operatorId: string, date: string): Promise<Set<string>> {
    const { data, error } = await supabase.rpc('service_days', { p_from: date, p_to: date, p_operator_id: operatorId })
    if (error) throw error
    return new Set(data.map(d => d.calendar_id))
  }

  return { loadSchedule, calendarsRunningOn }
}

/** Trips whose calendar runs (see calendarsRunningOn). */
export function tripsOnDate(trips: readonly TripRow[], runningCalendarIds: ReadonlySet<string>) {
  return trips.filter(trip => runningCalendarIds.has(trip.service_calendar_id))
}

/** IDs per request, so the address stays short. */
const ID_CHUNK = 150
export async function inChunks<T>(ids: readonly string[], read: (ids: string[]) => Promise<{ rows: T[] }>): Promise<T[]> {
  return (await Promise.all(chunked(ids, ID_CHUNK).map(read))).flatMap(r => r.rows)
}

/** Seconds from the start to the last stop, by pattern. */
export async function patternDurations(supabase: ReturnType<typeof useSupabaseClient<Database>>, patternIds: readonly string[]): Promise<Map<string, number>> {
  const offsets = await inChunks(patternIds, ids => fetchAllPages<{ pattern_id: string, arrival_offset: number }>((a, b) => supabase
    .from('pattern_stop')
    .select('pattern_id, arrival_offset')
    .in('pattern_id', ids)
    .order('pattern_id')
    .order('stop_sequence')
    .range(a, b)))
  const durations = new Map<string, number>()
  for (const o of offsets) durations.set(o.pattern_id, Math.max(durations.get(o.pattern_id) ?? 0, o.arrival_offset))
  return durations
}
