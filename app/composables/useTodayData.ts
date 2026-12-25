import type { Database } from '~/types/database.types'
import type { InstanceLike } from '~/utils/today'
import { plannedStartOf } from '~/utils/today'
import type { PlannedStop } from '~/utils/liveTrip'
import type { PatternRow, TripRow } from '~/composables/useScheduleData'
import { fetchAllPages } from '~/utils/paging'
import { FALLBACK_MS, FRESH_ENOUGH_MS, readDelay, SOON_MS } from '~/utils/staffStream'
import { keptUpcoming, liveIdsKey, missingIds, nothingLoaded, POLL_MS, refreshPlan, shouldPoll, todayKey } from '~/utils/todayRefresh'

type T = Database['public']['Tables']
type InstanceColumns = 'id' | 'kind' | 'status' | 'service_date' | 'trip_id' | 'pattern_id' | 'route_id' | 'vehicle_id'
  | 'title' | 'visible_until' | 'not_before' | 'planned_start' | 'started_at' | 'ended_at' | 'off_route_since' | 'last_confirmed_stop_sequence'
/** The bus that usually drives the trip (staff_trip): an instance has its own only once it is changed or starts. Null also for a driver who may not see it. */
type UsualVehicle = { vehicle_id: string | null } | null
export type TodayInstanceRow = Pick<T['trip_instance']['Row'], InstanceColumns> & {
  trip: Pick<T['trip']['Row'], 'start_time'> | null
  usual: UsualVehicle
  route: Pick<T['route']['Row'], 'name' | 'short_name' | 'color' | 'text_color'> | null
  stop_events: InstanceLike['stop_events']
}
export type PatternStopRow = Pick<T['pattern_stop']['Row'], 'pattern_id' | 'stop_sequence' | 'arrival_offset'> & {
  stop: { name: unknown } | null
}
export type PlannedStopRow = PlannedStop & { trip_instance_id: string }
type PatternRowRoute = { name: unknown, short_name: string | null, color: string | null, text_color: string | null }
export interface PlannedOnlyTrip { id: string, start_time: number, pattern: string, route: PatternRowRoute | null }

// Only the columns the page shows (office#115). A plain string keeps the type
// checker from expanding the nested select. Read through the staff view:
// riders may not read a trip's vehicle or progress, so the API roles cannot
// select them on trip_instance (buspilot-org/server#87). The view has the
// same columns, for staff only.
export const INSTANCE_SELECT: string = 'id, kind, status, service_date, trip_id, pattern_id, route_id, vehicle_id, title, visible_until, not_before, planned_start, started_at, ended_at, off_route_since, last_confirmed_stop_sequence, '
  + 'trip(start_time), usual:staff_trip(vehicle_id), route(name, short_name, color, text_color), stop_events:stop_event(stop_sequence, state, eta, arrived_at)'

/** A timetable trip of tomorrow (office#225): what its list and the question before cancelling show. */
export type TomorrowTripRow = Pick<T['trip_instance']['Row'], 'id' | 'kind' | 'status' | 'service_date' | 'vehicle_id'> & {
  trip: TodayInstanceRow['trip']
  usual: UsualVehicle
  route: TodayInstanceRow['route']
}
// Without stops: nothing has happened yet.
const TOMORROW_SELECT: string = 'id, kind, status, service_date, vehicle_id, trip(start_time), usual:staff_trip(vehicle_id), route(name, short_name, color, text_color)'

/** Live trips planned this many days ahead are listed with today's. */
export const UPCOMING_DAYS = 60

/**
 * Data of the Today page (office#115): polls today's trip instances,
 * tomorrow's timetable trips (office#225) and the vehicles' positions every 30 s while the tab is visible, live trips on
 * later days every 10 minutes, and everything else once per operator and
 * service date (see utils/todayRefresh). `paused` holds the poll, for example
 * while a dialog is open. `onMessages` is called when the messages with the
 * crew may have changed (CrewToday.vue reads them): the page holds one
 * stream for both.
 */
export function useTodayData(options: { paused: () => boolean, onMessages?: () => void }) {
  const supabase = useSupabaseClient<Database>()
  const user = useSupabaseUser()
  const op = useOperator()
  const config = useRuntimeConfig()
  const text = useText()
  const { loadSchedule, calendarsRunningOn } = useScheduleData()
  const { loadHolidays } = useNationalHolidays()

  const today = ref('')
  const now = ref(new Date())
  const instances = shallowRef<TodayInstanceRow[]>([])
  // Live trips planned for later days (tours planned ahead), listed with today's.
  const upcomingLive = shallowRef<TodayInstanceRow[]>([])
  /** null: not known (not read yet for this operator and day, or the read failed). */
  const tomorrowTrips = shallowRef<TomorrowTripRow[] | null>(null)
  const vehicles = shallowRef<Pick<T['vehicle']['Row'], 'id' | 'name' | 'active'>[]>([])
  const states = shallowRef<Pick<T['vehicle_state']['Row'], 'vehicle_id' | 'recorded_at' | 'speed_kmh' | 'phase' | 'last_trip_ended_at'>[]>([])
  // Buses two shifts share, among those without a recent position (office#189).
  const shared = shallowRef<ReadonlySet<string>>(new Set())
  const patternStops = shallowRef<PatternStopRow[]>([])
  const plannedStops = shallowRef<PlannedStopRow[]>([])
  const routes = shallowRef<{ id: string, name: unknown, visibility: string | null, active: boolean }[]>([])
  const stops = shallowRef<{ id: string, name: unknown }[]>([])
  const audiences = shallowRef<{ id: string, name: unknown }[] | null>(null)
  const ownVehicleIds = shallowRef<string[] | null>(null)
  const schedule = shallowRef<{ patterns: PatternRow[], trips: TripRow[] }>({ patterns: [], trips: [] })
  const running = shallowRef<ReadonlySet<string>>(new Set())

  let loaded = nothingLoaded()
  // Pattern stops and live trips' planned stops read so far, by pattern or
  // trip instance id (a pattern without stops counts as read).
  let patternStopsRead = new Set<string>()
  let plannedStopsRead = new Set<string>()
  // liveIdsKey() of today's instances at the last poll.
  let lastTodayLive: string | null = null
  // todayKey() of the last read of tomorrow's trips.
  let tomorrowKey: string | null = null
  // Whether the next read takes them too: not when only buses moved.
  let tomorrowDue = true
  let tomorrowReadAt = 0

  const isDriver = computed(() => op.role.value === 'driver')

  function todayInstances(operatorId: string, date: string) {
    return supabase
      .from('staff_trip_instance')
      .select(INSTANCE_SELECT)
      .eq('operator_id', operatorId)
      // Trips past midnight belong to yesterday's service date; keep those
      // still running.
      .or(`service_date.eq.${date},and(service_date.eq.${addDays(date, -1)},status.eq.active)`)
  }

  /** Tomorrow's timetable trips by start; live trips have a list of their own. */
  async function loadTomorrow(operatorId: string, date: string) {
    // Paged: PostgREST returns at most 1000 rows (office#116).
    const { rows } = await fetchAllPages<TomorrowTripRow>((from, to) => supabase
      .from('staff_trip_instance')
      .select(TOMORROW_SELECT)
      .eq('operator_id', operatorId)
      .eq('kind', 'scheduled')
      .eq('service_date', addDays(date, 1))
      .order('id')
      .range(from, to) as unknown as PromiseLike<{ data: TomorrowTripRow[] | null, error: unknown }>)
    return [...rows].sort((a, b) => (a.trip?.start_time ?? 0) - (b.trip?.start_time ?? 0))
  }

  async function loadStatic(operatorId: string, date: string, driver: boolean) {
    const [sch, run, veh, rt, sp, au, dv] = await Promise.all([
      loadSchedule(operatorId),
      calendarsRunningOn(operatorId, date),
      reference.vehicles(operatorId),
      reference.routes(operatorId),
      // Paged: PostgREST returns at most 1000 rows (office#116).
      fetchAllPages<{ id: string, name: unknown }>((from, to) => supabase.from('stop').select('id, name').eq('operator_id', operatorId).order('id').range(from, to)),
      // Drivers may not read audiences (RLS), so they cannot choose them.
      driver ? null : reference.audiences(operatorId),
      driver && user.value?.sub
        ? supabase.from('driver_vehicle').select('vehicle_id').eq('operator_id', operatorId).eq('user_id', user.value.sub)
        : null,
      loadHolidays(),
    ])
    if (dv?.error) throw dv.error
    return {
      apply() {
        schedule.value = { patterns: sch.patterns, trips: sch.trips }
        running.value = run
        vehicles.value = [...veh]
        routes.value = [...rt]
        stops.value = [...sp.rows].sort((a, b) => text(a.name).localeCompare(text(b.name)))
        audiences.value = au ? [...au] : null
        ownVehicleIds.value = driver ? (dv?.data ?? []).map(x => x.vehicle_id) : null
      },
    }
  }

  async function loadUpcoming(operatorId: string, date: string) {
    const { data, error } = await supabase
      .from('staff_trip_instance')
      .select(INSTANCE_SELECT)
      .eq('operator_id', operatorId)
      .eq('kind', 'live')
      .gt('service_date', date)
      .lte('service_date', addDays(date, UPCOMING_DAYS))
      .in('status', ['planned', 'active'])
      .order('service_date')
    if (error) throw error
    return data as unknown as TodayInstanceRow[]
  }

  const reference = useReferenceData()
  /** By day, then start; trips without a known start come first. */
  const startMs = (i: TodayInstanceRow) => plannedStartOf({ ...i, start_time: i.trip?.start_time ?? null }, op.timezone.value)?.getTime() ?? 0
  const byStart = (a: TodayInstanceRow, b: TodayInstanceRow) => a.service_date.localeCompare(b.service_date) || startMs(a) - startMs(b)

  const { loading, error, reload: loadAgain, refresh: loadChanges } = useOperatorLoader(async (operatorId, isStale) => {
    now.value = new Date()
    const date = dateInTimeZone(now.value, op.timezone.value)
    today.value = date
    const driver = isDriver.value
    const key = todayKey(operatorId, date, driver, user.value?.sub)
    const plan = refreshPlan(loaded, key, now.value.getTime())
    // Another operator or day: never list the old trips under the new heading.
    if (tomorrowKey !== key) {
      tomorrowTrips.value = null
      tomorrowKey = null
    }
    const readTomorrow = tomorrowDue || tomorrowKey === null
    tomorrowDue = false
    const settle = <V>(p: Promise<V>) => p.then(value => ({ value, err: null }), (err: unknown) => ({ value: null, err }))

    const [inst, st, stat, upc, tom] = await Promise.all([
      todayInstances(operatorId, date),
      supabase.from('vehicle_state').select('vehicle_id, recorded_at, speed_kmh, phase, last_trip_ended_at').eq('operator_id', operatorId),
      plan.static ? loadStatic(operatorId, date, driver) : null,
      plan.upcoming ? settle(loadUpcoming(operatorId, date)) : null,
      readTomorrow ? settle(loadTomorrow(operatorId, date)) : null,
    ]).catch((err: unknown) => {
      // Tomorrow's trips were not taken over either: still due.
      if (readTomorrow) tomorrowDue = true
      throw err
    })
    if (isStale()) {
      if (readTomorrow) tomorrowDue = true
      return
    }
    // Before anything else can fail. After a failed read, those shown stay.
    if (tom?.value) {
      tomorrowTrips.value = tom.value
      tomorrowKey = key
      tomorrowReadAt = Date.now()
    }
    else if (tom) tomorrowDue = true
    if (inst.error) throw inst.error
    if (st.error) throw st.error
    // Yesterday's trips that still run come first.
    const todayRows = (inst.data as unknown as TodayInstanceRow[]).sort(byStart)

    // A live trip that appears among today's or leaves them (moved to or
    // from another day) changes the list of later days too: read it again.
    const liveKey = liveIdsKey(todayRows)
    let later = upc
    if (!later && liveKey !== lastTodayLive) {
      later = await settle(loadUpcoming(operatorId, date))
      if (isStale()) return
    }
    const errors: unknown[] = []
    if (later?.err) errors.push(later.err)
    if (tom?.err) errors.push(tom.err)
    const upcomingRows = later?.value?.sort(byStart)
      ?? (loaded.upcomingKey === key ? keptUpcoming(upcomingLive.value, todayRows, date) : [])

    // Stops of the patterns and live trips listed that were not read yet,
    // such as a trip instance the engine just created. After a new read of
    // the schedule or of live trips, all of them (they may have been edited).
    let patternRead = stat ? new Set<string>() : patternStopsRead
    let plannedRead = later?.value ? new Set<string>() : plannedStopsRead
    const listed = [...todayRows, ...upcomingRows]
    const newPatterns = missingIds(listed.map(i => i.pattern_id), patternRead)
    const newLive = missingIds(listed.filter(i => i.kind === 'live').map(i => i.id), plannedRead)
    // Why a running bus has no recent position: only then the open shifts are
    // read. Drivers may not read other people's.
    const silent = driver ? [] : computeWarnings(todayRows.map(i => ({ ...i, start_time: null })), st.data ?? [], now.value, Number(config.public.stalePositionSeconds))
      .flatMap(w => (w.kind === 'stale_position' ? [w.vehicleId] : []))
    // Paged: PostgREST returns at most 1000 rows (office#116).
    const [ps, ls, sh] = await Promise.all([
      newPatterns.length > 0
        ? settle(fetchAllPages<PatternStopRow>((from, to) => supabase
            .from('pattern_stop')
            .select('pattern_id, stop_sequence, arrival_offset, stop(name)')
            .in('pattern_id', newPatterns)
            .order('pattern_id')
            .order('stop_sequence')
            .range(from, to) as unknown as PromiseLike<{ data: PatternStopRow[] | null, error: unknown }>))
        : null,
      newLive.length > 0
        ? settle(fetchAllPages<PlannedStopRow>((from, to) => supabase
            .from('trip_instance_stop')
            // All columns: any_order is missing on a server without it (server#120), and naming it would fail there.
            .select('*')
            .in('trip_instance_id', newLive)
            .order('trip_instance_id')
            .order('stop_sequence')
            .range(from, to)))
        : null,
      silent.length > 0
        ? supabase.from('shift').select('vehicle_id, tracking_device_id').eq('operator_id', operatorId).is('ended_at', null).in('vehicle_id', [...new Set(silent)])
        : null,
    ])
    if (isStale()) return

    // Each part that was read is kept even if another one failed, so a part
    // that keeps failing does not make every poll read everything.
    stat?.apply()
    instances.value = todayRows
    states.value = st.data ?? []
    // Best effort: without them the warning says "no new position", as before.
    shared.value = sharedBuses(sh?.data ?? [])
    upcomingLive.value = upcomingRows
    // After a failed read, try again at the next poll.
    if (!later?.err) lastTodayLive = liveKey
    loaded = { ...loaded, staticKey: key }
    if (later?.value) loaded = { ...loaded, upcomingKey: key, upcomingAt: now.value.getTime() }
    if (ps?.value) {
      const fetched = new Set(newPatterns)
      patternStops.value = [...patternStops.value.filter(p => !fetched.has(p.pattern_id)), ...ps.value.rows]
      patternRead = new Set([...patternRead, ...newPatterns])
    }
    else if (ps?.err) errors.push(ps.err)
    if (ls?.value) {
      const fetched = new Set(newLive)
      plannedStops.value = [...plannedStops.value.filter(p => !fetched.has(p.trip_instance_id)), ...ls.value.rows]
      plannedRead = new Set([...plannedRead, ...newLive])
    }
    else if (ls?.err) errors.push(ls.err)
    patternStopsRead = patternRead
    plannedStopsRead = plannedRead
    if (errors.length > 0) throw errors[0]
  }, { backOnline: 'own' })

  function reload() {
    tomorrowDue = true
    return loadAgain()
  }
  /** Reads what changes during the day, tomorrow's trips included. */
  function refresh() {
    tomorrowDue = true
    return loadChanges()
  }

  /** Reads everything again, reference data included: when the person asks. */
  function reloadAll() {
    loaded = nothingLoaded()
    return reload()
  }

  /**
   * Reads everything again after a live trip was saved or cancelled. That
   * changes no reference data, so vehicles, routes and the schedule stay
   * cached (office#143).
   */
  function reloadTrips() {
    loaded = nothingLoaded()
    return refresh()
  }

  // Scheduled trips the engine has not created an instance for (yet). The
  // server says which calendars run today (national holidays included).
  const plannedOnly = computed<PlannedOnlyTrip[]>(() => {
    const created = new Set(instances.value.filter(i => i.service_date === today.value).map(i => i.trip_id))
    const own = ownVehicleIds.value
    const patternById = new Map(schedule.value.patterns.map(p => [p.id, p]))
    return tripsOnDate(schedule.value.trips, running.value)
      .filter(trip => !created.has(trip.id))
      .filter(trip => !own || !trip.vehicle_id || own.includes(trip.vehicle_id))
      .map(trip => ({
        id: trip.id,
        start_time: trip.start_time,
        pattern: patternById.get(trip.pattern_id)?.name ?? '',
        route: patternById.get(trip.pattern_id)?.route ?? null,
      }))
  })

  // For live trips that follow a route (office#18), in the routes' order.
  const patterns = computed(() => {
    const order = new Map(routes.value.map((r, i) => [r.id, i]))
    return [...schedule.value.patterns].sort((a, b) => (order.get(a.route_id) ?? 0) - (order.get(b.route_id) ?? 0) || a.name.localeCompare(b.name))
  })

  // Poll only in a visible tab (a hidden one is throttled, not stopped); read
  // once when the tab comes back, as the Status page does, and count the
  // next 30 s from there. While the engine's staff stream is live
  // (server#286), read when it says trips changed, positions at most every
  // 30 s while buses move, and poll only every FALLBACK_MS as a safety net.
  const visible = () => document.visibilityState === 'visible'
  // Offline, the page keeps what it shows and reads when back (office#11).
  const canRead = () => visible() && isOnline()
  // When the running load started (see STUCK_MS).
  let loadingSince = Date.now()
  let lastPollAt = 0
  // A load that starts or ends counts as a read (the first one too).
  watch(loading, (on) => {
    if (on) loadingSince = Date.now()
    lastPollAt = Date.now()
  })
  let timer: ReturnType<typeof setInterval> | undefined
  let soon: ReturnType<typeof setTimeout> | undefined
  let soonAt = 0
  const mayPoll = () => shouldPoll({ visible: canRead(), loading: loading.value, loadingForMs: Date.now() - loadingSince, paused: options.paused() })
  /** `all` false: only buses moved, so tomorrow's trips are left out unless a change to trips waits. */
  function poll(all = true) {
    if (!mayPoll()) return
    // A poll keeps the cached reference data (office#117). A load still
    // running here is stuck: forget the cache too, so a hung cached read
    // is asked again instead of awaited for up to 5 minutes.
    const stuck = loading.value
    loadingSince = Date.now()
    lastPollAt = Date.now()
    void (stuck ? reload() : all ? refresh() : loadChanges())
  }
  /** A read in `ms`, unless one is due sooner already. */
  function pollIn(ms: number) {
    const at = Date.now() + ms
    if (soon !== undefined && soonAt <= at) return
    clearTimeout(soon)
    soonAt = at
    soon = setTimeout(() => {
      soon = undefined
      // A change waits for a running load or an open dialog, not for the
      // next poll; a hidden tab reads when it comes back.
      if (canRead() && !mayPoll()) return pollIn(SOON_MS)
      poll(false)
    }, ms)
  }
  const stream = useStaffStream((parts, fresh) => {
    // (Re)connected: changes may have been missed, unless just read.
    const justRead = fresh && Date.now() - lastPollAt < FRESH_ENOUGH_MS
    // That read may have left tomorrow's trips out: the next one takes them.
    if (fresh && Date.now() - tomorrowReadAt >= FRESH_ENOUGH_MS) tomorrowDue = true
    if (justRead) return
    if (parts.includes('messages')) options.onMessages?.()
    if (fresh || parts.includes('trips')) tomorrowDue = true
    if (fresh) return pollIn(0)
    const ms = readDelay(parts, ['trips'], Date.now() - lastPollAt, POLL_MS)
    if (ms !== null) pollIn(ms)
  })
  onBackOnline(() => {
    tomorrowDue = true
    return pollIn(0)
  })
  function startTimer() {
    clearInterval(timer)
    timer = setInterval(() => {
      poll()
      if (canRead()) options.onMessages?.()
    }, stream.live.value ? FALLBACK_MS : POLL_MS)
  }
  watch(stream.live, startTimer)
  function onVisibility() {
    if (!visible()) return
    startTimer()
    poll()
    if (canRead()) options.onMessages?.()
  }
  onMounted(() => {
    startTimer()
    document.addEventListener('visibilitychange', onVisibility)
  })
  onBeforeUnmount(() => {
    clearInterval(timer)
    clearTimeout(soon)
    document.removeEventListener('visibilitychange', onVisibility)
  })

  return {
    today, now, instances, upcomingLive, tomorrowTrips, vehicles, states, shared, patternStops, plannedStops, plannedOnly,
    routes, patterns, stops, audiences, ownVehicleIds, isDriver, loading, error, reload, reloadAll, reloadTrips, refresh,
  }
}
