// Data of the plan for one day (office#24): the planned shifts (with the days
// around it, for shifts past midnight), the day's trips, vehicle bookings and
// who may drive which vehicle.
import type { Database } from '~/types/database.types'
import type { PlanBooking, PlannedShift, PlanTrip } from '~/utils/dayPlan'

interface TripRow {
  id: string
  kind: 'scheduled' | 'live'
  status: string
  title: unknown
  vehicle_id: string | null
  pattern_id: string | null
  not_before: string | null
  planned_start: string | null
  trip: { start_time: number, vehicle_id: string | null } | null
  route: { name: unknown, short_name: string | null } | null
  trip_pattern: { name: string } | null
}
type ShiftRow = Omit<PlannedShift, 'tripIds' | 'laterTripIds'> & { planned_shift_trip: { trip_instance_id: string }[], planned_shift_timetable_trip: { trip_id: string }[] }

// Plain strings keep the type checker from expanding the nested selects.
export const PLAN_SHIFT_SELECT: string = 'id, service_date, user_id, vehicle_id, starts_at, ends_at, note, updated_at, weekly_shift_id, changed_by_hand, planned_shift_trip(trip_instance_id), planned_shift_timetable_trip(trip_id)'
// Through the staff views: a trip's vehicle is for staff only (server#87).
const TRIP_SELECT: string = 'id, kind, status, title, vehicle_id, pattern_id, not_before, planned_start, trip:staff_trip(start_time, vehicle_id), route(name, short_name), trip_pattern(name)'

export function useDayPlan(date: Ref<string>) {
  const supabase = useSupabaseClient<Database>()
  const op = useOperator()
  const { t } = useI18n()
  const text = useText()
  const reference = useReferenceData()
  const staffNames = useStaffNames()
  const { loadSchedule } = useScheduleData()

  const data = shallowRef<{
    operatorId: string
    date: string
    shifts: PlannedShift[]
    trips: TripRow[]
    /** Seconds from the start to the last stop, by pattern. */
    durations: Map<string, number>
    /** First and last planned time of a live trip. */
    liveTimes: Map<string, { start: string | null, end: string | null }>
    bookings: PlanBooking[]
    driverVehicles: Set<string>
    vehicles: { id: string, name: string, active: boolean }[]
    /** Timetable trips from the weekly plan that the day gets later, by ID. */
    laterTrips: Map<string, { label: string, start: number }>
  } | null>(null)

  const { loading, error, refresh, reload } = useOperatorLoader(async (operatorId, isStale) => {
    const day = date.value
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return
    const from = zonedInstant(addDays(day, -1), 0, op.timezone.value).toISOString()
    const to = zonedInstant(addDays(day, 2), 0, op.timezone.value).toISOString()
    const [shifts, trips, bookings, allowed, vehicles] = await Promise.all([
      fetchAllPages<ShiftRow>((a, b) => supabase
        .from('planned_shift')
        .select(PLAN_SHIFT_SELECT)
        .eq('operator_id', operatorId)
        .gte('service_date', addDays(day, -1))
        .lte('service_date', addDays(day, 1))
        .order('starts_at')
        .order('id')
        .range(a, b) as unknown as PromiseLike<{ data: ShiftRow[] | null, error: unknown }>),
      fetchAllPages<TripRow>((a, b) => supabase
        .from('staff_trip_instance')
        .select(TRIP_SELECT)
        .eq('operator_id', operatorId)
        .eq('service_date', day)
        .order('id')
        .range(a, b) as unknown as PromiseLike<{ data: TripRow[] | null, error: unknown }>),
      fetchAllPages<PlanBooking>((a, b) => supabase
        .from('vehicle_booking')
        .select('id, vehicle_id, kind, starts_at, ends_at, purpose, driver_id')
        .eq('operator_id', operatorId)
        .is('cancelled_at', null)
        .lt('starts_at', to)
        .gt('ends_at', from)
        .order('starts_at')
        .order('id')
        .range(a, b)),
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
    const patterns = [...new Set(trips.rows.flatMap(x => (x.pattern_id ? [x.pattern_id] : [])))]
    const live = trips.rows.filter(x => x.kind === 'live').map(x => x.id)
    const later = new Set(shifts.rows.filter(s => s.service_date === day).flatMap(s => s.planned_shift_timetable_trip.map(x => x.trip_id)))
    const [durations, schedule, planned] = await Promise.all([
      patternDurations(supabase, patterns),
      later.size > 0 ? loadSchedule(operatorId) : null,
      inChunks(live, ids => fetchAllPages<{ trip_instance_id: string, planned_arrival: string | null, planned_departure: string | null }>((a, b) => supabase
        .from('trip_instance_stop')
        .select('trip_instance_id, planned_arrival, planned_departure')
        .in('trip_instance_id', ids)
        .order('trip_instance_id')
        .order('stop_sequence')
        .range(a, b))),
    ])
    if (isStale()) return
    const patternById = new Map(schedule?.patterns.map(p => [p.id, p]))
    const laterTrips = new Map(schedule?.trips.filter(x => later.has(x.id))
      .map(x => [x.id, { label: timetableTripLabel(x.start_time, patternById.get(x.pattern_id), text), start: x.start_time }]))
    const liveTimes = new Map<string, { start: string | null, end: string | null }>()
    for (const id of live) {
      const times = planned.filter(p => p.trip_instance_id === id).flatMap(p => [p.planned_arrival, p.planned_departure]).filter(x => x !== null).sort()
      liveTimes.set(id, { start: times[0] ?? null, end: times.at(-1) ?? null })
    }
    data.value = {
      operatorId,
      date: day,
      shifts: uniqueById(shifts.rows).map(({ planned_shift_trip: rows, planned_shift_timetable_trip: laterRows, ...s }) => ({
        ...s, tripIds: rows.map(r => r.trip_instance_id), laterTripIds: laterRows.map(r => r.trip_id),
      })),
      trips: uniqueById(trips.rows),
      durations,
      liveTimes,
      bookings: uniqueById(bookings.rows),
      driverVehicles: new Set(allowed.rows.map(x => `${x.user_id} ${x.vehicle_id}`)),
      vehicles: [...vehicles],
      laterTrips,
    }
  })
  watch(date, () => void refresh())

  // Only this operator's and this day's: never the last one's while loading.
  const current = computed(() => (data.value?.operatorId === op.currentId.value && data.value?.date === date.value ? data.value : null))
  const vehicles = computed(() => current.value?.vehicles ?? [])
  const around = computed(() => current.value?.shifts ?? [])
  const shifts = computed(() => around.value.filter(s => s.service_date === date.value))
  const laterTrips = computed(() => current.value?.laterTrips ?? new Map<string, { label: string, start: number }>())
  const bookings = computed(() => current.value?.bookings ?? [])
  const inactiveVehicles = computed(() => new Set(vehicles.value.filter(v => !v.active).map(v => v.id)))

  const trips = computed(() => new Map((current.value?.trips ?? []).map((x): [string, PlanTrip] => {
    const d = current.value!
    let start: string | null
    let end: string | null
    if (x.trip) {
      const at = zonedInstant(d.date, x.trip.start_time, op.timezone.value)
      start = at.toISOString()
      end = new Date(at.getTime() + (d.durations.get(x.pattern_id ?? '') ?? 0) * 1000).toISOString()
    }
    else {
      const times = d.liveTimes.get(x.id)
      start = times?.start ?? x.planned_start ?? x.not_before
      // Along a route (server#354): from its planned (else earliest) start, as long as the route takes.
      const takes = d.durations.get(x.pattern_id ?? '')
      end = times?.end ?? (start && takes ? new Date(Date.parse(start) + takes * 1000).toISOString() : null)
    }
    const route = x.route ? x.route.short_name || text(x.route.name) : ''
    const name = x.kind === 'live' ? text(x.title) || route || t('today.liveTrip') : [route, x.trip_pattern?.name].filter(Boolean).join(' · ') || t('shifts.trip')
    return [x.id, {
      id: x.id,
      label: [start ? plannedInput(start, d.date, op.timezone.value) : '', name].filter(Boolean).join(' '),
      // As the engine: the day's vehicle, else the timetable's usual one.
      vehicle_id: x.vehicle_id ?? x.trip?.vehicle_id ?? null,
      start,
      end,
      cancelled: x.status === 'cancelled',
      started: x.status !== 'planned',
      usualBus: !x.vehicle_id && !!x.trip?.vehicle_id,
    }]
  })))

  /** As start_shift() decides: owners and editors any bus, drivers the ones chosen for them. */
  function mayDrive(userId: string, vehicleId: string): boolean | null {
    const person = staffNames.staff.value.find(s => s.user_id === userId)
    if (!person || !current.value) return null
    return person.role !== 'driver' || current.value.driverVehicles.has(`${userId} ${vehicleId}`)
  }

  return { loading, error, refresh, reload, loaded: computed(() => !!current.value), vehicles, around, shifts, trips, laterTrips, bookings, inactiveVehicles, staffNames, mayDrive }
}
