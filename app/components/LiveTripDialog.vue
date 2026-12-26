<script setup lang="ts">
// Create or edit a live (one-off) trip of one of three kinds (office#18):
// along a route, with planned stops in order, or from a start to a
// destination; with its vehicle, the audiences that see it (with or without
// the map) and how long riders see it. A trip riders see needs a start and an
// arrival time; without them it stays for staff only. Drivers create trips
// for their own vehicles; the server checks that (staff_trip_access).
//
// A saved trip can be copied to another day (office#66): the form opens with
// all it has but the date. The way back can be saved in the same go, as a
// trip of its own. A place that is not among the stops yet is added here.
//
// One call saves the whole form (save_live_trip: trip, planned stops and
// audiences in one transaction, with the caller's rights). If it fails,
// nothing is saved and the dialog stays open with what was typed.
import type { Database, Json } from '~/types/database.types'
import type { LiveTripKind, NotBeforeError, PlannedStop, StopTimeError } from '~/utils/liveTrip'
import type { PerParentKey } from '~/utils/limits'
import type { StopItem } from '~/utils/stopList'
import type { LngLat } from '~/utils/wkb'

type T = Database['public']['Tables']
export type LiveTripRow = Pick<T['trip_instance']['Row'], 'id' | 'service_date' | 'title' | 'vehicle_id' | 'route_id' | 'pattern_id' | 'visible_until' | 'not_before' | 'planned_start' | 'status'>

const props = defineProps<{
  trip: LiveTripRow | null
  /** `trip` is copied to a new one, not edited. */
  copy?: boolean
  vehicles: readonly { id: string, name: string, active?: boolean }[]
  routes: readonly { id: string, name: unknown, visibility: string | null, active?: boolean }[]
  /** For trips along a route, in the order to list them. */
  patterns: readonly { id: string, name: string, route_id: string, shape_id: string | null, archived_at: string | null, valid_from?: string | null, valid_until?: string | null }[]
  stops: readonly { id: string, name: unknown }[]
  /** Null when the user may not read audiences (drivers). */
  audiences: readonly { id: string, name: unknown }[] | null
  /** Drivers must pick one of these vehicles; null for editors. */
  ownVehicleIds: readonly string[] | null
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()

interface StopForm { key: number, origin: number | null, stopId: string | null, arrival: string, departure: string, locked: boolean }
interface AudienceForm { on: boolean, map: boolean }

// The trip being edited; null for a new one, also a copy.
const edited = computed(() => (props.copy ? null : props.trip))
const tripId = ref<string | null>(null)
const serviceDate = ref('')
const title = ref<I18nText>({})
const vehicleId = ref<string | null>(null)
const kind = ref<LiveTripKind>('stops')
// The route chosen for a trip with planned stops; a trip along a route has its pattern's.
const chosenRouteId = ref<string | null>(null)
const patternId = ref<string | null>(null)
const { today: todayNow, nameWithDays } = usePatternDays()
const routeId = computed(() => (kind.value === 'route'
  ? props.patterns.find(p => p.id === patternId.value)?.route_id ?? edited.value?.route_id ?? null
  : chosenRouteId.value))
const visibleUntil = ref('')
// Earliest start, as typed ("15:00", "25:10" after midnight on the service date).
const notBefore = ref<string | null>('')
// Whether the saved earliest start could be shown, so clearing it removes it.
const notBeforeShown = ref(false)
// Along a route: when the trip should leave the first stop, as typed (server#355).
const plannedStart = ref<string | null>('')
const plannedStartShown = ref(false)
const stopRows = ref<StopForm[]>([])
const audienceForm = ref<Record<string, AudienceForm>>({})
const savedStops = shallowRef<PlannedStop[]>([])
const savedAudiences = shallowRef<{ audience_id: string, can_see_map: boolean }[]>([])
const loadingPlan = ref(false)
// Whether the saved plan of an existing trip was read. A save sends the full
// lists of stops and audiences, so without the saved ones it would delete them.
const planLoaded = ref(false)
const planFailed = ref(false)
// The route as saved (set on open).
const savedRouteId = ref<string | null>(null)
// Shown before a save that removes or re-creates planned stops.
const confirmLoss = ref(false)
const busy = ref(false)
// The way back, saved with a new trip.
const withReturn = ref(false)
const returnDeparture = ref('')
const returnArrival = ref('')
// The way there was saved but the way back was not: saving again saves only that.
const outboundSaved = ref(false)
// What a copied trip had that is not in use any more.
const gone = ref<('vehicle' | 'route')[]>([])
const activeVehicle = (id: string | null) => !!id && props.vehicles.some(v => v.id === id && v.active !== false)
const activeRoute = (id: string) => props.routes.some(r => r.id === id && r.active !== false)
let nextKey = 0
// Whether the server knows stops in any order (server#120); without, they are not offered.
const anyOrderKnown = ref(false)
// The first of the stops in any order, as an index of the rows; null: all in order.
const anyOrderFrom = ref<number | null>(null)
// Counts openings, so an answer that comes late does not reach another trip's form.
let opening = 0
const placeOpen = ref(false)

const isDriver = computed(() => props.ownVehicleIds !== null)
// Set when the dialog opens (the page may stay open past midnight).
const today = ref('')
const VISIBLE_AFTER_LAST_STOP_MS = 2 * 60 * 60 * 1000
// A way back for staff only may have no arrival time: room for a long drive.
const RETURN_WITHOUT_ARRIVAL_MS = 12 * 60 * 60 * 1000
const tz = computed(() => op.timezone.value)

function emptyAudiences(): Record<string, AudienceForm> {
  return Object.fromEntries((props.audiences ?? []).map(a => [a.id, { on: false, map: false }]))
}

watch(open, async (isOpen) => {
  opening++
  placeOpen.value = false
  loadingPlan.value = false
  if (!isOpen) return
  const tr = props.trip
  const copy = !!tr && !!props.copy
  today.value = dateInTimeZone(new Date(), tz.value)
  tripId.value = copy ? null : tr?.id ?? null
  // A copy: the person chooses the day.
  serviceDate.value = copy ? '' : tr?.service_date ?? today.value
  title.value = i18nFormValue(tr?.title, op.languages.value)
  const own = props.ownVehicleIds
  vehicleId.value = tr && !(copy && own && !own.includes(tr.vehicle_id ?? '')) ? tr.vehicle_id : (own?.length === 1 ? own[0]! : null)
  kind.value = tr?.pattern_id ? 'route' : 'stops'
  chosenRouteId.value = tr?.route_id ?? null
  // An old trip's bus or route may be out of use: choose again, not by surprise.
  gone.value = []
  if (copy && !own && !activeVehicle(tr.vehicle_id)) {
    vehicleId.value = null
    gone.value.push('vehicle')
  }
  if (copy && !tr.pattern_id && tr.route_id && !activeRoute(tr.route_id)) {
    chosenRouteId.value = null
    gone.value.push('route')
  }
  patternId.value = tr?.pattern_id && (!copy || props.patterns.some(p => p.id === tr.pattern_id && usable(p))) ? tr.pattern_id : null
  savedRouteId.value = tr?.route_id ?? null
  // New trips: empty = until a while after the last stop (see save).
  visibleUntil.value = tr && !copy ? toLocalInput(tr.visible_until, tz.value) : ''
  notBefore.value = tr ? plannedInput(tr.not_before, tr.service_date, tz.value) : ''
  notBeforeShown.value = !!notBefore.value
  // A trip saved before there was a planned start has its departure time as the earliest start.
  plannedStart.value = tr?.pattern_id ? plannedInput(tr.planned_start ?? tr.not_before, tr.service_date, tz.value) : ''
  plannedStartShown.value = !!plannedStart.value
  stopRows.value = []
  confirmLoss.value = false
  withReturn.value = false
  returnDeparture.value = ''
  returnArrival.value = ''
  outboundSaved.value = false
  audienceForm.value = emptyAudiences()
  savedStops.value = []
  savedAudiences.value = []
  planLoaded.value = false
  planFailed.value = false
  anyOrderFrom.value = null
  if (tr) await loadPlan(tr)
  else stopRows.value = [newRow(), newRow()]
  // No saved stop shows it: ask.
  if (!anyOrderKnown.value && savedStops.value.length === 0) await askAnyOrder()
}, { immediate: true })

// Audiences can arrive or change after the form was filled (the page
// reloads); every listed audience needs a form entry.
watch(() => props.audiences, (list) => {
  for (const a of list ?? []) audienceForm.value[a.id] ??= { on: false, map: false }
}, { immediate: true })

function newRow(): StopForm {
  return { key: nextKey++, origin: null, stopId: null, arrival: '', departure: '', locked: false }
}

/** Saved planned stops, their progress and audiences of a trip, into the form. */
async function loadPlan({ id, service_date }: LiveTripRow) {
  const mine = opening
  loadingPlan.value = true
  const [st, ev, au] = await Promise.all([
    supabase.from('trip_instance_stop').select('*').eq('trip_instance_id', id).order('stop_sequence'),
    supabase.from('stop_event').select('stop_sequence, state').eq('trip_instance_id', id),
    props.audiences ? supabase.from('trip_instance_audience').select('audience_id, can_see_map').eq('trip_instance_id', id) : null,
  ])
  // Closed or opened again meanwhile.
  if (mine !== opening) return
  loadingPlan.value = false
  const failed = [st, ev, au].find(r => r?.error)
  if (failed?.error) {
    planFailed.value = true
    return notify.error(failed.error)
  }
  const plan = st.data ?? []
  const chosen = au?.data ?? []
  // Nothing of a copy is saved yet: its stops are new ones.
  savedStops.value = props.copy ? [] : plan
  savedAudiences.value = props.copy ? [] : chosen
  const reached = new Set((ev.data ?? []).filter(e => e.state !== 'upcoming' && e.state !== 'approaching').map(e => e.stop_sequence))
  if (plan.length > 0) anyOrderKnown.value = 'any_order' in plan[0]!
  const open = anyOrderStart(plan)
  // The last one left of them, already reached: the server keeps its mark, so it is sent back as it is.
  const kept = !props.copy && plan.at(-1)?.any_order && reached.has(plan.at(-1)!.stop_sequence) ? plan.length - 1 : null
  anyOrderFrom.value = open < plan.length ? open : kept
  planLoaded.value = true
  stopRows.value = plan.map(s => ({
    key: nextKey++,
    origin: props.copy ? null : s.stop_sequence,
    stopId: s.stop_id,
    arrival: plannedInput(s.planned_arrival, service_date, tz.value),
    departure: plannedInput(s.planned_departure, service_date, tz.value),
    locked: !props.copy && reached.has(s.stop_sequence),
  }))
  kind.value = savedKind(props.trip?.pattern_id ?? null, stopRows.value)
  const form = emptyAudiences()
  for (const a of chosen) form[a.audience_id] = { on: true, map: a.can_see_map }
  audienceForm.value = form
}

/** Whether the server has the mark. Reads at most one row; an error means no. */
async function askAnyOrder() {
  const { error } = await supabase.from('trip_instance_stop').select('any_order').limit(1)
  if (!error) anyOrderKnown.value = true
}

// Choices
// Drivers pick one of their vehicles; a trip that any vehicle may run (no
// vehicle) can stay so when a driver edits it.
const driverKeepsAnyVehicle = computed(() => isDriver.value && !!edited.value && edited.value.vehicle_id === null)
const vehicleItems = computed(() => {
  const list = isDriver.value ? props.vehicles.filter(v => props.ownVehicleIds!.includes(v.id)) : props.vehicles
  return [
    ...(!isDriver.value || driverKeepsAnyVehicle.value ? [{ value: null, title: t('live.noVehicle') }] : []),
    ...list.filter(v => v.active !== false || v.id === vehicleId.value).map(v => ({ value: v.id, title: v.name })),
  ]
})
const routeItems = computed(() => [
  { value: null, title: t('live.noRoute') },
  ...props.routes.filter(r => r.active !== false || r.id === chosenRouteId.value).map(r => ({ value: r.id, title: text(r.name) })),
])
// The route's name, then the pattern's (a route can have several: there and
// back, or by way of another stop). Only those the engine can follow: it needs
// the line the bus drives.
/** On the trip's day (office#234); without a day yet: today or later on. */
function usedThen(p: (typeof props.patterns)[number]) {
  return serviceDate.value ? patternUse(p, serviceDate.value) === 'now' : inUse(p, todayNow())
}
function usable(p: (typeof props.patterns)[number]) {
  return usedThen(p) && !!p.shape_id && props.routes.find(r => r.id === p.route_id)?.active !== false
}
const patternItems = computed(() => byUse(props.patterns, todayNow())
  .filter(p => p.id === patternId.value || usable(p))
  .map(p => ({ value: p.id, title: [text(props.routes.find(r => r.id === p.route_id)?.name), nameWithDays(p)].filter(Boolean).join(' · ') })))
/** The day was changed to one on which the chosen route pattern is not used. */
const patternNotThen = computed(() => {
  const p = !tripId.value && serviceDate.value ? props.patterns.find(x => x.id === patternId.value) : undefined
  return !!p && !p.archived_at && !usedThen(p)
})
// Places added here that the page's list does not have yet.
const addedStops = shallowRef<{ id: string, name: unknown }[]>([])
watch(op.currentId, () => {
  addedStops.value = []
  placeStops.value = null
})
// Without any stop yet, say so; undefined: Vuetify's "nothing found" (a search without a match).
const noStopsText = computed(() => stopItems.value.length ? undefined : t('live.noStops'))
const stopItems = computed(() => [...props.stops, ...addedStops.value.filter(a => !props.stops.some(s => s.id === a.id))]
  .map(s => ({ value: s.id, title: text(s.name) })))
const routeVisibility = computed(() => {
  if (!routeId.value) return null
  const r = props.routes.find(x => x.id === routeId.value)
  return r ? (r.visibility ?? op.operator.value?.default_visibility ?? 'invited_eta') : null
})
const mapCapped = computed(() => routeVisibility.value === 'invited_eta')

// A new place (office#66): a stop like any other, so it can be chosen again next time.
const placeStops = shallowRef<StopItem[] | null>(null)
const placeBusy = ref(false)
const placeNear = computed(() => {
  const chosen = stopRows.value.flatMap(r => placeStops.value?.find(s => s.id === r.stopId)?.coordinates ?? [])
  return chosen.length > 0 ? chosen.slice(0, 2) as LngLat : placeStops.value?.find(s => s.coordinates)?.coordinates ?? null
})
async function readStops() {
  const operatorId = op.currentId.value
  if (!operatorId) return false
  placeBusy.value = true
  try {
    placeStops.value = (await cachedStops(supabase, operatorId, { routes: false })).stops
    return op.currentId.value === operatorId
  }
  catch (err) {
    notify.error(err)
    return false
  }
  finally {
    placeBusy.value = false
  }
}
async function newPlace() {
  const mine = opening
  if (await readStops() && mine === opening) placeOpen.value = true
}
async function placeSaved(id: string) {
  forgetReferences(op.currentId.value, ['stops', 'stopsBare'])
  const mine = opening
  if (await readStops() && mine === opening) usePlace(id)
}
/** Into the first row without a stop; else as a new last stop, or as the destination. */
function usePlace(id: string) {
  const stop = placeStops.value?.find(s => s.id === id)
  if (!stop) return
  addedStops.value = [...addedStops.value.filter(a => a.id !== id), { id, name: stop.name }]
  const empty = stopRows.value.find(r => !r.stopId)
  if (empty) empty.stopId = id
  else if (kind.value === 'ends' && !stopRows.value.at(-1)!.locked) stopRows.value.at(-1)!.stopId = id
  else if (kind.value === 'stops' && stopRows.value.length < LIST_MAX.stopsPerLiveTrip) stopRows.value.push({ ...newRow(), stopId: id })
  else notify.info(t('live.placeSaved'))
}

// Kinds. A saved trip along a route stays one, and the others cannot become one.
const KINDS: LiveTripKind[] = ['route', 'stops', 'ends']
function kindDisabled(k: LiveTripKind) {
  if (tripId.value && (k === 'route') !== (kind.value === 'route')) return true
  return k === 'ends' && kind.value === 'stops' && !fitsEnds(stopRows.value)
}
function setKind(k: LiveTripKind | null) {
  if (!k || k === kind.value || kindDisabled(k)) return
  kind.value = k
  if (k !== 'ends') return
  anyOrderFrom.value = null
  // Two rows; the first leaves, the last arrives. A time in the field that is hidden now moves over.
  const rows = stopRows.value.length > 2 ? stopRows.value.filter(r => r.stopId) : [...stopRows.value]
  while (rows.length < 2) rows.push(newRow())
  const [first, last] = rows as [StopForm, StopForm]
  stopRows.value = [
    { ...first, arrival: '', departure: first.departure || first.arrival },
    { ...last, arrival: last.arrival || last.departure, departure: '' },
  ]
}

// Planned stops
function moveRow(index: number, delta: number) {
  const rows = [...stopRows.value]
  const target = index + delta
  if (target < 0 || target >= rows.length) return
  ;[rows[index], rows[target]] = [rows[target]!, rows[index]!]
  stopRows.value = rows
}
function removeRow(index: number) {
  stopRows.value = stopRows.value.filter((_, i) => i !== index)
  const from = anyOrderFrom.value
  if (from === null) return
  if (index < from) anyOrderFrom.value = Math.max(1, from - 1)
  // One stop alone has an order.
  if (!anyOrderFixed.value && stopRows.value.length - anyOrderFrom.value! < 2) anyOrderFrom.value = null
}

// Stops in any order (server#120): the last ones, from `anyOrderFrom` on. A
// row moved across that line, or added at the end, belongs to them.
const inAnyOrder = (index: number) => anyOrderFrom.value !== null && index >= anyOrderFrom.value
// Once the bus came to one of them, the server keeps the mark.
const anyOrderFixed = computed(() => stopRows.value.some((r, i) => r.locked && inAnyOrder(i)))
const anyOrderItems = computed(() => {
  const n = stopRows.value.length
  const first = Math.max(1, stopRows.value.findLastIndex((r, i) => r.locked && !inAnyOrder(i)) + 1)
  return [
    { value: null, title: t('live.inOrder') },
    ...Array.from({ length: Math.max(0, n - 1 - first) }, (_, i) => ({ value: n - 2 - i, title: t('live.lastInAnyOrder', { n: i + 2 }) })),
  ]
})
// One stop alone (the others were taken out on the way) has nothing to choose or say.
const anyOrderSeveral = computed(() => anyOrderFrom.value !== null && stopRows.value.length - anyOrderFrom.value >= 2)
const anyOrderOffered = computed(() => anyOrderKnown.value && kind.value === 'stops'
  && (anyOrderFrom.value === null ? anyOrderItems.value.length > 1 : anyOrderSeveral.value))
/** Moving this row up would change which stops are in any order, too late for that. */
const lineFixed = (index: number) => anyOrderFixed.value && index === anyOrderFrom.value

const plannedRows = computed(() => (kind.value === 'route' ? [] : stopRows.value).map((r, i) => {
  const arrival = plannedInstant(r.arrival, serviceDate.value, tz.value)
  const departure = plannedInstant(r.departure, serviceDate.value, tz.value)
  return {
    origin: r.origin,
    stop_id: r.stopId ?? '',
    planned_arrival: arrival ?? null,
    planned_departure: departure ?? null,
    any_order: inAnyOrder(i),
    invalid: arrival === undefined || departure === undefined,
  }
}))
const timeErrors = computed<(StopTimeError | null)[]>(() => stopTimeErrors(plannedRows.value))

// Visible until, read in the operator's time zone. Empty: two hours after
// the last planned time, or the end of the service day without times. Riders
// see nothing after it, so it must not end before the first stop.
const plannedTimes = computed(() => plannedRows.value.flatMap(r => [r.planned_arrival, r.planned_departure]).filter((x): x is string => !!x).sort())
const visibleUntilIso = computed(() => {
  if (visibleUntil.value) return fromLocalInput(visibleUntil.value, tz.value)
  const last = plannedTimes.value.at(-1)
  if (last) return new Date(new Date(last).getTime() + VISIBLE_AFTER_LAST_STOP_MS).toISOString()
  if (!serviceDate.value) return null
  const dayEnd = zonedInstant(addDays(serviceDate.value, 1), 0, tz.value).getTime()
  // A late trip along a route runs past midnight.
  const start = plannedStartIso.value ? new Date(plannedStartIso.value).getTime() + ROUTE_TRIP_VISIBLE_MS : 0
  return new Date(Math.max(dayEnd, start)).toISOString()
})
// Riders must see the trip until its last stop.
const visibleUntilError = computed(() => {
  const last = plannedTimes.value.at(-1) ?? plannedStartIso.value ?? (serviceDate.value ? zonedInstant(serviceDate.value, 0, tz.value).toISOString() : null)
  return visibleUntil.value && visibleUntilIso.value && last && visibleUntilIso.value <= last ? t('live.errors.visible_until_too_early') : null
})

// Earliest start: the trip starts no earlier (server#121). It must leave the
// trip time to run, so not after its end (as save_live_trip checks it).
const notBeforeIso = computed(() => (kind.value === 'route' ? null : plannedInstant(notBefore.value ?? '', serviceDate.value, tz.value)))
const notBeforeErr = computed<NotBeforeError | null>(() =>
  notBeforeError(notBeforeIso.value, liveTripEnd(plannedRows.value, serviceDate.value, tz.value, visibleUntilIso.value)))

// Departure time of a trip along a route: riders get the planned time of every
// stop from it, and the bus may leave a little earlier, as on a scheduled trip.
const plannedStartIso = computed(() => (kind.value === 'route' ? plannedInstant(plannedStart.value ?? '', serviceDate.value, tz.value) : null))
const plannedStartErr = computed(() => plannedStartError(plannedStartIso.value, serviceDate.value, tz.value))

// Riders see the trip through its route or an audience chosen here.
const shared = computed(() => kind.value === 'route' || !!routeId.value || Object.values(audienceForm.value).some(a => a.on))
// Drivers cannot see the audiences, so a saved trip that has its times keeps them.
const timedBefore = computed(() => isDriver.value && savedStops.value.length > 1 && !riderTimesMissing('stops', true, null, savedStops.value))
// Not asked for once the bus is on its way, or while the saved plan is not here.
const timesMissing = computed(() => !!serviceDate.value
  && (tripId.value ? planLoaded.value && props.trip?.status === 'planned' : true)
  && riderTimesMissing(kind.value, shared.value || timedBefore.value, plannedStartIso.value, plannedRows.value))

// The way back: only for a new trip that does not follow a route.
const hasReturn = computed(() => withReturn.value && !tripId.value && kind.value !== 'route')
const returnTimes = computed(() => ({
  departure: plannedInstant(returnDeparture.value, serviceDate.value, tz.value),
  arrival: plannedInstant(returnArrival.value, serviceDate.value, tz.value),
}))
const returnErrors = computed(() => returnTimeErrors(returnTimes.value.departure, returnTimes.value.arrival, plannedTimes.value.at(-1) ?? null))
/** What the way back still needs, said next to the save button. */
const returnNeeds = computed(() => {
  if (!hasReturn.value || !serviceDate.value || returnErrors.value.departure || returnErrors.value.arrival) return null
  const { departure, arrival } = returnTimes.value
  if (stopRows.value.length < 2) return 'live.returnStopsNeeded'
  if (!departure) return 'live.returnDepartureNeeded'
  // Without a last time, the server follows a trip only until its day is
  // over: from 20:00 on, that could be while the bus is still driving.
  const evening = zonedInstant(serviceDate.value, 20 * 3600, tz.value).toISOString()
  return !arrival && (shared.value || departure >= evening) ? 'live.returnArrivalNeeded' : null
})
const returnOk = computed(() => !hasReturn.value || (!returnNeeds.value && !returnErrors.value.departure && !returnErrors.value.arrival))

// The server takes at most 200 stops and 50 audiences per live trip.
const chosenAudiences = computed(() => Object.values(audienceForm.value).filter(a => a.on).length)
const tooManyStops = computed(() => stopRows.value.length > LIST_MAX.stopsPerLiveTrip)
const tooManyAudiences = computed(() => chosenAudiences.value > LIST_MAX.audiencesPerLiveTrip)
function capText(key: PerParentKey, n: number, over: boolean) {
  const limit = t(`limits.perParent.${key}`, { n })
  return over ? t('limits.reduce', { limit }) : limit
}

const valid = computed(() =>
  !!cleanI18nText(title.value)
  && !!serviceDate.value
  && (!isDriver.value || !!vehicleId.value || driverKeepsAnyVehicle.value)
  && (kind.value === 'route' ? !!patternId.value && !patternNotThen.value : stopRows.value.length > 0 && stopRows.value.every(r => !!r.stopId))
  && !timesMissing.value
  && returnOk.value
  && !tooManyStops.value
  && !tooManyAudiences.value
  && timeErrors.value.every(e => e === null)
  && !visibleUntilError.value
  && !notBeforeErr.value
  && !plannedStartErr.value
  && (!props.trip || planLoaded.value)
  && (!!tripId.value || serviceDate.value >= today.value),
)

// The planned stops to save, with their sequences. Stops that the save
// removes or re-creates (moved or given another stop): riders who follow them
// lose their alerts (subscriptions cascade). Staff cannot read subscriptions,
// so the console warns whenever this happens.
const stopPlan = computed(() => planStops(savedStops.value, plannedRows.value))
// A server without the mark is not sent one.
const stopsToSave = computed(() => stopPlan.value.stops.map((s, i) => (anyOrderKnown.value ? { ...s, any_order: inAnyOrder(i) } : s)))
const lostStops = computed(() => stopPlan.value.remove.length)
// Removing an audience or changing the route can also take the trip away from
// riders who follow its stops (the server drops their subscriptions).
const removedAudiences = computed(() => {
  if (!props.audiences) return 0
  const chosen = new Set(Object.entries(audienceForm.value).filter(([, a]) => a.on).map(([id]) => id))
  return savedAudiences.value.filter(a => !chosen.has(a.audience_id)).length
})
const routeChanged = computed(() => !!tripId.value && routeId.value !== savedRouteId.value)
const accessLoss = computed(() => !!tripId.value && savedStops.value.length > 0 && (removedAudiences.value > 0 || routeChanged.value))

async function save(confirmed = false) {
  const operatorId = op.currentId.value
  if (busy.value || !operatorId || !(outboundSaved.value ? returnOk.value : valid.value)) return
  if ((lostStops.value > 0 || accessLoss.value) && !confirmed) {
    confirmLoss.value = true
    return
  }
  confirmLoss.value = false
  busy.value = true
  // The whole form: on an update, title, vehicle, route and visible_until
  // replace the saved values (an omitted argument is null and clears it).
  // The service date cannot change after creation. Drivers do not manage
  // audiences: without the list the server keeps them as they are.
  const common = {
    p_operator_id: operatorId,
    p_vehicle_id: vehicleId.value ?? undefined,
    p_route_id: routeId.value ?? undefined,
    // Along a route, the route's riders see it. The rider app does not list
    // such a trip for other audiences, so none are chosen; saved ones stay.
    p_audiences: kind.value === 'route'
      ? (tripId.value || !props.audiences ? undefined : [])
      : props.audiences
      ? Object.entries(audienceForm.value)
          .filter(([, a]) => a.on)
          .map(([audienceId, a]) => ({ audience_id: audienceId, can_see_map: effectiveMapPermission(a.map, routeVisibility.value) }))
      : undefined,
  }
  const name = cleanI18nText(title.value)!
  const there = {
    ...common,
    p_trip_id: tripId.value ?? undefined,
    p_title: name,
    p_visible_until: visibleUntilIso.value ?? undefined,
    p_service_date: tripId.value ? undefined : serviceDate.value,
    // Empty: removes a saved time ('-infinity'), else none. Along a route the
    // field stands for both: an earliest start saved in its place goes too.
    p_not_before: timeParam(notBeforeIso.value ?? null, edited.value?.not_before, kind.value === 'route' ? !!plannedStartIso.value || plannedStartShown.value : notBeforeShown.value),
    // Along a route: only for a new trip (it cannot change), and without planned stops.
    ...(kind.value === 'route'
      ? {
          p_planned_start: timeParam(plannedStartIso.value ?? null, edited.value?.planned_start, plannedStartShown.value),
          ...(tripId.value ? {} : { p_pattern_id: patternId.value! }),
        }
      : { p_stops: stopsToSave.value as unknown as Json }),
  }
  // The way back is a trip of its own, so riders see each with its times.
  // Both are read from the form now: nothing typed while saving gets in.
  const wayBack = () => {
    const departure = returnTimes.value.departure!
    const arrival = returnTimes.value.arrival ?? null
    return {
      ...common,
      p_title: returnTitle(name, TEXT_MAX.name),
      p_service_date: serviceDate.value,
      p_visible_until: new Date(new Date(arrival ?? departure).getTime() + (arrival ? VISIBLE_AFTER_LAST_STOP_MS : RETURN_WITHOUT_ARRIVAL_MS)).toISOString(),
      p_stops: returnStops(plannedRows.value, departure, arrival) as unknown as Json,
    }
  }
  const back = hasReturn.value ? wayBack() : null
  let { error } = outboundSaved.value ? { error: null } : await supabase.rpc('save_live_trip', there)
  if (!error && back) {
    error = (await supabase.rpc('save_live_trip', back)).error
    // The way there is saved: the page shows it. Only the way back's times
    // stay on screen, so the two trips cannot end up different.
    if (error) {
      outboundSaved.value = true
      emit('saved')
    }
  }
  busy.value = false
  // All or nothing: after an error the saved state is unchanged and the form
  // keeps what was typed, so saving again retries the same change.
  if (error) {
    const known = liveTripSaveError(error)
    return known ? notify.problem(t(`live.errors.${known}`)) : notify.error(error)
  }
  notify.success(t('common.saved'))
  open.value = false
  emit('saved')
}

const timeErrorText = (e: StopTimeError | null | undefined) => (e ? t(`live.errors.${e}`) : '')
</script>

<template>
  <v-dialog v-model="open" max-width="860" scrollable :persistent="busy || outboundSaved">
    <v-card :title="t(tripId ? 'live.edit' : copy ? 'live.copyTitle' : 'live.new')" data-testid="live-trip-dialog">
      <v-card-text v-if="outboundSaved">
        <v-alert type="warning" variant="tonal" density="compact" class="mb-4" data-testid="live-return-not-saved">{{ t('live.returnNotSaved') }}</v-alert>
        <p class="text-body-2 mb-3">{{ text(returnTitle(cleanI18nText(title) ?? {}, TEXT_MAX.name)) }} · {{ serviceDate }}</p>
        <LiveTripReturn v-model:departure="returnDeparture" v-model:arrival="returnArrival" :shared="shared" :departure-error="returnErrors.departure" :arrival-error="returnErrors.arrival" />
      </v-card-text>
      <v-card-text v-else>
        <v-alert v-if="copy" type="info" variant="tonal" density="compact" class="mb-4" data-testid="live-copy-hint">{{ t(isDriver ? 'live.copyHintDriver' : 'live.copyHint') }}</v-alert>
        <v-alert v-for="g in gone" :key="g" type="warning" variant="tonal" density="compact" class="mb-4" data-testid="live-gone">{{ t(`live.gone.${g}`) }}</v-alert>
        <I18nTextField v-model="title" :languages="op.languages.value" :label="t('live.tripTitle')" :hint="t('live.tripTitleHint')" :maxlength="TEXT_MAX.name" required />
        <v-row dense>
          <v-col cols="12" sm="4">
            <v-text-field
              v-model="serviceDate"
              type="date"
              :min="tripId ? undefined : today"
              :label="t('live.date')"
              :disabled="!!tripId"
              :error-messages="!tripId && serviceDate && serviceDate < today ? [t('live.errors.date_past')] : []"
              data-testid="live-date"
            />
          </v-col>
          <v-col cols="12" sm="4">
            <v-select v-model="vehicleId" :items="vehicleItems" :label="t('live.vehicle')" :hint="isDriver ? t('live.ownVehicleHint') : ''" persistent-hint data-testid="live-vehicle" />
          </v-col>
          <v-col cols="12" sm="4">
            <v-select v-if="kind !== 'route'" v-model="chosenRouteId" :items="routeItems" :label="t('live.route')" :hint="t('live.routeHint')" persistent-hint data-testid="live-route" />
          </v-col>
        </v-row>

        <h3 id="live-kind" class="text-subtitle-1 mt-4 mb-1">{{ t('live.kind') }}</h3>
        <v-radio-group :model-value="kind" aria-labelledby="live-kind" density="compact" hide-details class="mb-4" @update:model-value="v => setKind(v as LiveTripKind | null)">
          <v-radio v-for="k in KINDS" :key="k" :value="k" :disabled="kindDisabled(k)" :data-testid="`live-kind-${k}`">
            <template #label>
              <span>{{ t(`live.kinds.${k}`) }} <span class="text-caption text-medium-emphasis">{{ t(`live.kindHints.${k}`) }}</span></span>
            </template>
          </v-radio>
        </v-radio-group>
        <p v-if="KINDS.some(kindDisabled)" class="text-caption text-medium-emphasis mb-4">{{ t(tripId ? 'live.kindFixed' : 'live.endsDisabled') }}</p>

        <v-row v-if="kind === 'route'" dense>
          <v-col cols="12" sm="8">
            <v-autocomplete v-model="patternId" :items="patternItems" :label="t('live.pattern')" :disabled="!!tripId" :error-messages="patternNotThen ? [t('live.patternNotThen')] : []" :hint="tripId ? t('live.patternFixed') : t('live.patternHint')" persistent-hint :no-data-text="t('live.noPatterns')" data-testid="live-pattern" />
            <p v-if="copy && trip?.pattern_id && !patternId" class="text-caption mt-1" data-testid="live-route-gone">{{ t('live.routeGone') }}</p>
          </v-col>
          <v-col cols="12" sm="4">
            <v-text-field
              v-model="plannedStart"
              :label="t('live.start')"
              :hint="t('live.startHint')"
              placeholder="15:00"
              :error-messages="plannedStartErr ? [t(`live.errors.${plannedStartErr}`)] : []"
              persistent-hint
              data-testid="live-start"
            />
          </v-col>
        </v-row>
        <template v-else>
        <h3 class="text-subtitle-1 mt-4 mb-1">{{ kind === 'ends' ? t('live.ends') : t('live.stops') }}</h3>
        <p class="text-caption text-medium-emphasis mb-2">{{ kind === 'ends' ? t('live.endsHint') : t('live.stopsHint') }}</p>
        <v-progress-linear v-if="loadingPlan" indeterminate class="mb-2" />
        <div
          v-for="(row, index) in stopRows"
          :key="row.key"
          class="d-flex flex-wrap align-start ga-2 mb-2"
          data-testid="live-stop-row"
        >
          <span v-if="kind === 'stops'" class="text-body-2 tabular pt-2" style="width: 1.5rem">{{ index + 1 }}.</span>
          <v-autocomplete
            v-model="row.stopId"
            :items="stopItems"
            :no-data-text="noStopsText"
            :label="kind === 'ends' ? t(index === 0 ? 'live.from' : 'live.to') : t('live.stop')"
            :disabled="row.locked"
            hide-details="auto"
            style="min-width: 220px; flex: 2 1 220px"
            data-testid="live-stop"
          />
          <v-text-field
            v-if="kind === 'stops' || index > 0"
            v-model="row.arrival"
            :label="kind === 'ends' ? t('live.arrivalAbout') : t('live.arrival')"
            placeholder="10:30"
            :disabled="row.locked"
            :error-messages="kind === 'ends' && timeErrors[index] ? [timeErrorText(timeErrors[index])] : []"
            hide-details="auto"
            :style="kind === 'ends' ? 'min-width: 130px; max-width: 160px' : 'min-width: 90px; max-width: 110px'"
            data-testid="live-arrival"
          />
          <v-text-field
            v-if="kind === 'stops' || index === 0"
            v-model="row.departure"
            :label="t('live.departure')"
            placeholder="10:45"
            :disabled="row.locked"
            :error-messages="timeErrors[index] ? [timeErrorText(timeErrors[index])] : []"
            hide-details="auto"
            :style="{ minWidth: kind === 'ends' ? '130px' : '90px', maxWidth: '160px' }"
            data-testid="live-departure"
          />
          <div v-if="kind === 'stops'" class="d-flex">
            <v-btn size="small" variant="text" icon="mdi-arrow-up" :aria-label="t('live.moveUp')" :disabled="index === 0 || row.locked || stopRows[index - 1]?.locked || lineFixed(index)" @click="moveRow(index, -1)" />
            <v-btn size="small" variant="text" icon="mdi-arrow-down" :aria-label="t('live.moveDown')" :disabled="index === stopRows.length - 1 || row.locked || stopRows[index + 1]?.locked || lineFixed(index + 1)" @click="moveRow(index, 1)" />
            <v-btn size="small" variant="text" icon="mdi-close" :aria-label="t('common.delete')" :disabled="row.locked" @click="removeRow(index)" />
          </div>
          <span v-if="kind === 'stops' && anyOrderSeveral && inAnyOrder(index)" class="text-caption text-medium-emphasis w-100 ml-8" data-testid="live-any-order-row">{{ t('live.anyOrderRow') }}</span>
          <span v-if="row.locked" class="text-caption text-medium-emphasis w-100 ml-8">{{ t('live.reached') }}</span>
        </div>
        <v-btn v-if="kind === 'stops'" size="small" variant="tonal" prepend-icon="mdi-plus" :disabled="stopRows.length >= LIST_MAX.stopsPerLiveTrip" data-testid="live-add-stop" @click="stopRows.push(newRow())">{{ t('live.addStop') }}</v-btn>
        <p v-if="stopRows.length >= LIST_MAX.stopsPerLiveTrip" class="text-caption mt-2" :class="tooManyStops ? 'text-error' : 'text-medium-emphasis'" data-testid="live-stops-cap">{{ capText('stops_per_live_trip', LIST_MAX.stopsPerLiveTrip, tooManyStops) }}</p>
        <v-select
          v-if="anyOrderOffered"
          v-model="anyOrderFrom"
          :items="anyOrderItems"
          :label="t('live.anyOrder')"
          :hint="t(anyOrderFixed ? 'live.anyOrderFixed' : 'live.anyOrderHint')"
          :disabled="anyOrderFixed"
          persistent-hint
          class="mt-4 mb-2"
          style="max-width: 480px"
          data-testid="live-any-order"
        />
        <v-btn v-if="op.canEdit.value" size="small" variant="text" prepend-icon="mdi-map-marker-plus" :loading="placeBusy" data-testid="live-new-place" @click="newPlace">{{ t('live.newPlace') }}</v-btn>
        <p v-else class="text-caption text-medium-emphasis mt-2">{{ t('live.newPlaceAsk') }}</p>
        <template v-if="!tripId">
          <v-switch v-model="withReturn" :label="t('live.withReturn')" color="primary" density="compact" hide-details class="mt-2" data-testid="live-with-return" />
          <template v-if="withReturn">
            <p class="text-caption text-medium-emphasis mb-2">{{ t(isDriver ? 'live.returnHintDriver' : 'live.returnHint') }}</p>
            <LiveTripReturn v-model:departure="returnDeparture" v-model:arrival="returnArrival" :shared="shared" :departure-error="returnErrors.departure" :arrival-error="returnErrors.arrival" />
          </template>
        </template>
        </template>

        <h3 class="text-subtitle-1 mt-4 mb-1">{{ t('live.audiences') }}</h3>
        <p v-if="kind === 'route'" class="text-body-2 text-medium-emphasis">{{ t('live.routeRiders') }}</p>
        <template v-else-if="audiences">
          <p class="text-caption text-medium-emphasis mb-2">{{ routeId ? t('live.audiencesWithRoute') : t('live.audiencesHint') }}<template v-if="!shared"> {{ t('live.staffOnly') }}</template></p>
          <v-alert v-if="mapCapped" type="info" variant="tonal" density="compact" class="mb-2">{{ t('live.mapCapped') }}</v-alert>
          <div v-for="a in audiences.filter(x => audienceForm[x.id])" :key="a.id" class="d-flex flex-wrap align-center ga-4" data-testid="live-audience">
            <v-checkbox v-model="audienceForm[a.id]!.on" :label="text(a.name)" :disabled="!audienceForm[a.id]!.on && chosenAudiences >= LIST_MAX.audiencesPerLiveTrip" density="compact" hide-details style="min-width: 220px" />
            <v-switch
              :model-value="audienceForm[a.id]!.map && !mapCapped"
              :label="t('live.canSeeMap')"
              :disabled="!audienceForm[a.id]!.on || mapCapped"
              color="primary"
              density="compact"
              hide-details
              @update:model-value="v => (audienceForm[a.id]!.map = !!v)"
            />
          </div>
          <p v-if="chosenAudiences >= LIST_MAX.audiencesPerLiveTrip" class="text-caption" :class="tooManyAudiences ? 'text-error' : 'text-medium-emphasis'" data-testid="live-audiences-cap">{{ capText('audiences_per_live_trip', LIST_MAX.audiencesPerLiveTrip, tooManyAudiences) }}</p>
          <p v-if="audiences.length === 0" class="text-body-2 text-medium-emphasis">{{ t('live.noAudiences') }}</p>
        </template>
        <v-alert v-else type="info" variant="tonal" density="compact">{{ t('live.driverAudiences') }}</v-alert>

        <v-row dense class="mt-4">
          <v-col v-if="kind !== 'route'" cols="12" sm="6">
            <v-text-field
              v-model="notBefore"
              :label="t('live.notBefore')"
              :hint="t('live.notBeforeHint')"
              placeholder="15:00"
              :error-messages="notBeforeErr ? [t(`live.errors.${notBeforeErr}`)] : []"
              persistent-hint
              clearable
              style="max-width: 320px"
              data-testid="live-not-before"
            />
          </v-col>
          <v-col cols="12" sm="6">
            <v-text-field
              v-model="visibleUntil"
              type="datetime-local"
              :label="t('live.visibleUntil')"
              :hint="t(kind === 'route' ? 'live.visibleUntilHintRoute' : 'live.visibleUntilHint')"
              :placeholder="visibleUntil ? undefined : t(kind === 'route' ? 'live.visibleUntilAutoRoute' : 'live.visibleUntilAuto')"
              :error-messages="visibleUntilError ? [visibleUntilError] : []"
              persistent-hint
              persistent-placeholder
              clearable
              style="max-width: 320px"
              data-testid="live-visible-until"
            />
          </v-col>
        </v-row>
      </v-card-text>
      <!-- Next to the save button, so its reason is in view. -->
      <v-alert v-if="planFailed" type="error" variant="tonal" density="compact" class="mx-4" data-testid="live-plan-failed">{{ t('live.planFailed') }}</v-alert>
      <v-alert v-else-if="timesMissing && (kind !== 'route' || patternId)" type="info" variant="tonal" density="compact" class="mx-4" data-testid="live-times-needed">
        {{ t(kind === 'route' ? 'live.startNeeded' : stopRows.length < 2 ? 'live.twoStopsNeeded' : 'live.timesNeeded') }}
      </v-alert>
      <v-alert v-if="returnNeeds" type="info" variant="tonal" density="compact" class="mx-4 mt-1" data-testid="live-return-needed">{{ t(returnNeeds) }}</v-alert>
      <v-alert v-if="confirmLoss" type="warning" variant="tonal" density="compact" class="mx-4" data-testid="live-confirm-loss">
        <template v-if="lostStops > 0">{{ t('live.lossWarning', { n: lostStops }) }}</template>
        <template v-if="accessLoss"> {{ t('live.accessLossWarning') }}</template>
        <template #append>
          <v-btn size="small" variant="text" @click="confirmLoss = false">{{ t('common.cancel') }}</v-btn>
          <v-btn size="small" color="warning" variant="flat" :loading="busy" data-testid="live-confirm-save" @click="save(true)">{{ t('live.saveAnyway') }}</v-btn>
        </template>
      </v-alert>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" :disabled="busy" @click="open = false">{{ outboundSaved ? t('common.close') : t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="outboundSaved ? !returnOk : !valid" data-testid="live-save" @click="save()">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
    <StopDialog v-if="placeStops" v-model="placeOpen" :stop="null" :stops="placeStops" :near="placeNear" offer-existing @saved="placeSaved" @use="usePlace" />
  </v-dialog>
</template>
