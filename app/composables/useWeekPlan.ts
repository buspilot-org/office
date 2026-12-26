// Data of the weekly plan (office#202): the regular shifts, the timetable's
// trips with the weekdays they run on, and who may drive which vehicle.
import type { Database } from '~/types/database.types'
import type { PatternRow } from '~/composables/useScheduleData'
import type { WeeklyShift, WeekTrip } from '~/utils/weekPlan'

type ShiftRow = Omit<WeeklyShift, 'tripIds'> & { weekly_shift_trip: { trip_id: string }[] }
// Plain string: keeps the type checker from expanding the nested select.
const WEEKLY_SELECT: string = 'id, weekdays, user_id, vehicle_id, start_time, end_time, start_date, end_date, with_trips, skip_national_holidays, note, updated_at, weekly_shift_trip(trip_id)'

export function useWeekPlan() {
  const supabase = useSupabaseClient<Database>()
  const op = useOperator()
  const text = useText()
  const reference = useReferenceData()
  const { loadSchedule } = useScheduleData()
  const staffNames = useStaffNames()
  const { nameWithDays } = usePatternDays()

  const data = shallowRef<{
    operatorId: string
    today: string
    shifts: WeeklyShift[]
    schedule: Awaited<ReturnType<typeof loadSchedule>>
    activeRoutes: Set<string>
    /** Seconds from the start to the last stop, by pattern. */
    durations: Map<string, number>
    driverVehicles: Set<string>
    vehicles: { id: string, name: string, active: boolean }[]
  } | null>(null)

  const { loading, error, refresh, reload } = useOperatorLoader(async (operatorId, isStale) => {
    const [shifts, schedule, routes, allowed, vehicles] = await Promise.all([
      fetchAllPages<ShiftRow>((a, b) => supabase
        .from('weekly_shift')
        .select(WEEKLY_SELECT)
        .eq('operator_id', operatorId)
        .order('start_time')
        .order('id')
        .range(a, b) as unknown as PromiseLike<{ data: ShiftRow[] | null, error: unknown }>),
      loadSchedule(operatorId),
      reference.routes(operatorId),
      fetchAllPages<{ user_id: string, vehicle_id: string }>((a, b) => supabase
        .from('driver_vehicle')
        .select('user_id, vehicle_id')
        .eq('operator_id', operatorId)
        .order('user_id')
        .order('vehicle_id')
        .range(a, b)),
      reference.vehicles(operatorId),
      staffNames.load(operatorId, isStale, { strict: true, pastStaff: false }),
    ])
    if (isStale()) return
    const durations = await patternDurations(supabase, [...new Set(schedule.trips.map(x => x.pattern_id))])
    if (isStale()) return
    data.value = {
      operatorId,
      today: dateInTimeZone(new Date(), op.timezone.value),
      shifts: uniqueById(shifts.rows).map(({ weekly_shift_trip: rows, ...s }) => ({ ...s, tripIds: rows.map(r => r.trip_id) })),
      schedule,
      activeRoutes: new Set(routes.filter(r => r.active).map(r => r.id)),
      durations,
      driverVehicles: new Set(allowed.rows.map(x => `${x.user_id} ${x.vehicle_id}`)),
      vehicles: [...vehicles],
    }
  })

  // Only this operator's: never the last one's while loading.
  const current = computed(() => (data.value?.operatorId === op.currentId.value ? data.value : null))
  const shifts = computed(() => current.value?.shifts ?? [])
  const vehicles = computed(() => current.value?.vehicles ?? [])
  const inactiveVehicles = computed(() => new Set(vehicles.value.filter(v => !v.active).map(v => v.id)))

  const trips = computed(() => {
    const d = current.value
    if (!d) return new Map<string, WeekTrip>()
    const patterns = new Map(d.schedule.patterns.map(p => [p.id, p]))
    const calendars = new Map(d.schedule.calendars.map(c => [c.id, c]))
    return new Map(d.schedule.trips.map((x): [string, WeekTrip] => {
      const pattern = patterns.get(x.pattern_id)
      const calendar = calendars.get(x.service_calendar_id)
      const runs = !!pattern && !pattern.archived_at && d.activeRoutes.has(pattern.route_id) && !!calendar && calendar.end_date >= d.today
      return [x.id, {
        id: x.id,
        label: timetableTripLabel(x.start_time, pattern && { ...pattern, name: nameWithDays(pattern) }, text),
        vehicle_id: x.vehicle_id,
        start: x.start_time,
        end: x.start_time + (d.durations.get(x.pattern_id) ?? 0),
        weekdays: runs ? calendar.weekdays : 0,
      }]
    }))
  })

  /** As start_shift() decides: owners and editors any bus, drivers the ones chosen for them. */
  function mayDrive(userId: string, vehicleId: string): boolean | null {
    const person = staffNames.staff.value.find(s => s.user_id === userId)
    if (!person || !current.value) return null
    return person.role !== 'driver' || current.value.driverVehicles.has(`${userId} ${vehicleId}`)
  }

  return { loading, error, refresh, reload, loaded: computed(() => !!current.value), shifts, trips, vehicles, inactiveVehicles, staffNames, mayDrive }
}

/** "07:30 A · Morning loop" */
export function timetableTripLabel(start: number, pattern: PatternRow | undefined, text: (value: unknown) => string): string {
  const route = pattern?.route ? pattern.route.short_name || text(pattern.route.name) : ''
  return [formatTimeOfDay(start), [route, pattern?.name].filter(Boolean).join(' · ')].filter(Boolean).join(' ')
}
