<script setup lang="ts">
// Shift log (server#29): who drove which vehicle and trips, the crew,
// check-in and check-out, handovers, and checklist records with failed checks
// first. Personal data about employees: owners and editors only (RLS and the
// page roles), never riders. CSV export for an inspection (alcohol check).
import type { Database } from '~/types/database.types'
import type { CsvContext, RecordRow, ShiftRow, VehicleChangeRow } from '~/utils/shiftLog'
import type { OverlapNote } from '~/utils/shiftOverlap'
import type { ShiftNote } from '~/utils/crewMessages'
import { FRESH_ENOUGH_MS, SOON_MS } from '~/utils/staffStream'

definePageMeta({ roles: ['owner', 'editor'] })

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()
const text = useText()
const staffNames = useStaffNames()

interface TripRow {
  id: string
  service_date: string
  vehicle_id: string | null
  started_at: string | null
  ended_at: string | null
  kind: string
  title: unknown
  route: { name: unknown, short_name: string | null } | null
}

const todayLocal = computed(() => dateInTimeZone(new Date(), op.timezone.value))
const from = ref(daysBefore(todayLocal.value, 6))
const to = ref(todayLocal.value)
const tab = ref<'shifts' | 'checks'>('shifts')

const shifts = shallowRef<ShiftRow[]>([])
const records = shallowRef<RecordRow[]>([])
const trips = shallowRef<TripRow[]>([])
const changes = shallowRef<VehicleChangeRow[]>([])
// Notes about two drivers' shifts on one bus (office#189), whatever the period shown.
const notes = shallowRef<OverlapNote[]>([])
// The shifts in those notes that the period leaves out.
const notedShifts = shallowRef<ShiftRow[]>([])
const knownShifts = computed(() => [...shifts.value, ...notedShifts.value])
// What the crew wrote to the office (office#201). Not in the exports: a note may name a child.
const crewNotes = shallowRef<ShiftNote[]>([])
const options = shallowRef<Map<string, { value: string, label: unknown }[]>>(new Map())
const now = ref(new Date())
// The first day whose driven routes the plan covers (server#365); null without a limit.
const routePlan = shallowRef<{ operatorId: string, firstDay: string | null } | null>(null)
const firstRouteDay = computed(() => (routePlan.value?.operatorId === op.currentId.value ? routePlan.value.firstDay : null))

const rangeValid = computed(() => /^\d{4}-\d{2}-\d{2}$/.test(from.value) && /^\d{4}-\d{2}-\d{2}$/.test(to.value) && from.value <= to.value)

// The range asked for with "Show". Loading again (after a confirmation, or
// back online) never takes over dates that are still being typed.
const asked = shallowRef({ from: from.value, to: to.value })
// The range the shown data (and so the export) was loaded for.
const applied = ref<{ from: string, to: string } | null>(null)
const truncated = ref(false)

const SHIFT_SELECT = 'id, vehicle_id, vehicle_name, started_at, started_by, bus_screen, started_offline, ended_at, ended_how, ended_by, takeover_of, tracking_device_id, shift_crew(user_id, role, tracking, joined_at, left_at)'
const CHANGE_SELECT = 'id, shift_id, from_vehicle_id, from_vehicle_name, to_vehicle_id, to_vehicle_name, changed_at, changed_by, takeover_of'
// Shift IDs per request for the bus changes, so the URL stays short.
const CHANGE_ID_CHUNK = 150
const RECORD_SELECT = 'id, checklist_id, checklist_name, template, moment, shift_id, vehicle_name, user_id, user_name, answers, passed, blocking_failed, checked_at, confirmed_by, confirmed_at, cleared_by_record_id, template_kind, device_id'

// Put away here: an answer read just before that must not bring one back.
const putAway = new Set<string>()
async function readOverlaps(operatorId: string): Promise<OverlapNote[]> {
  const { data, error: err } = await supabase
    .from('shift_overlap_note')
    .select(OVERLAP_COLUMNS)
    .eq('operator_id', operatorId)
    .order('overlap_from', { ascending: false })
    .order('id')
  if (err) throw err
  return data.filter(n => !putAway.has(n.id))
}

async function readCrewNotes(operatorId: string, shiftIds: readonly string[]): Promise<{ rows: ShiftNote[], truncated: boolean }> {
  const parts = await Promise.all(chunked(shiftIds, CHANGE_ID_CHUNK).map(ids => fetchAllPages<ShiftNote>((a, b) => supabase
    .from('shift_note')
    .select(SHIFT_NOTE_COLUMNS)
    .eq('operator_id', operatorId)
    .in('shift_id', ids)
    .order('written_at')
    .order('id')
    .range(a, b))))
  return { rows: uniqueById(parts.flatMap(p => p.rows)), truncated: parts.some(p => p.truncated) }
}

let shownFor: string | null = null
const { loading, error, refresh } = useOperatorLoader(async (operatorId, isStale) => {
  if (shownFor !== operatorId) {
    // Never another operator's people and notes, also when the read fails.
    shownFor = operatorId
    shifts.value = []
    notedShifts.value = []
    notes.value = []
    crewNotes.value = []
    records.value = []
    trips.value = []
    changes.value = []
  }
  now.value = new Date()
  const range = asked.value
  const { start, end } = dateRange(range.from, range.to, op.timezone.value)
  // Complete lists, read page by page (the API returns at most 1000 rows).
  const [s, r, items, usage, noteRows] = await Promise.all([
    fetchAllPages((a, b) => supabase
      .from('shift')
      .select(SHIFT_SELECT)
      .eq('operator_id', operatorId)
      .lt('started_at', end)
      .or(`ended_at.is.null,ended_at.gte."${start}"`)
      .order('started_at', { ascending: false })
      .order('id')
      .range(a, b)),
    fetchAllPages((a, b) => supabase
      .from('checklist_record')
      .select(RECORD_SELECT)
      .eq('operator_id', operatorId)
      .gte('checked_at', start)
      .lt('checked_at', end)
      .order('checked_at', { ascending: false })
      .order('id')
      .range(a, b)),
    supabase.from('checklist_item').select('id, options').eq('operator_id', operatorId).eq('kind', 'choice'),
    supabase.rpc('operator_plan_usage', { p_operator_id: operatorId }),
    readOverlaps(operatorId),
  ])
  if (isStale()) return
  if (items.error) throw items.error
  // New rows arriving between page requests can repeat a row: keep the first.
  const shiftRows = uniqueById(s.rows as unknown as ShiftRow[])
  const missing = missingIds(noteRows.flatMap(n => [n.shift_id, n.other_shift_id]), new Set(shiftRows.map(x => x.id)))
  const notedRows: ShiftRow[] = []
  for (const ids of chunked(missing, CHANGE_ID_CHUNK)) {
    const more = await supabase.from('shift').select(SHIFT_SELECT).eq('operator_id', operatorId).in('id', ids)
    if (isStale()) return
    if (more.error) throw more.error
    notedRows.push(...(more.data as unknown as ShiftRow[]))
  }
  let tripRows: TripRow[] = []
  let tripsTruncated = false

  // "Change bus" during a shift (office#39): only the changes of the shifts
  // shown, by shift ID (indexed), in a few requests for a long period.
  const changeRows: VehicleChangeRow[] = []
  let changesTruncated = false
  for (const ids of chunked(shiftRows.map(x => x.id), CHANGE_ID_CHUNK)) {
    const c = await fetchAllPages((a, b) => supabase
      .from('shift_vehicle_change')
      .select(CHANGE_SELECT)
      .eq('operator_id', operatorId)
      .in('shift_id', ids)
      .order('changed_at')
      .order('id')
      .range(a, b))
    if (isStale()) return
    changeRows.push(...(c.rows as VehicleChangeRow[]))
    changesTruncated ||= c.truncated
  }

  const written = await readCrewNotes(operatorId, shiftRows.map(x => x.id))
  if (isStale()) return

  // Trips the shifts' vehicles started while a shift was open (each bus a
  // shift was on, for its own stretch).
  const vehicleIds = [...new Set([
    ...shiftRows.map(x => x.vehicle_id),
    ...changeRows.flatMap(c => [c.from_vehicle_id, c.to_vehicle_id]),
  ].filter((id): id is string => !!id))]
  if (vehicleIds.length > 0) {
    const earliest = shiftRows.reduce((min, x) => (x.started_at < min ? x.started_at : min), end)
    const latest = shiftRows.reduce((max, x) => {
      const until = x.ended_at ?? now.value.toISOString()
      return until > max ? until : max
    }, earliest)
    // The vehicle of a trip is for staff only: read through the staff view
    // (buspilot-org/server#87).
    const tr = await fetchAllPages((a, b) => supabase
      .from('staff_trip_instance')
      .select('id, service_date, vehicle_id, started_at, ended_at, kind, title, route(name, short_name)')
      .eq('operator_id', operatorId)
      .in('vehicle_id', vehicleIds)
      .gte('started_at', earliest)
      .lte('started_at', latest)
      .order('started_at')
      .order('id')
      .range(a, b))
    if (isStale()) return
    tripRows = uniqueById(tr.rows as unknown as TripRow[])
    tripsTruncated = tr.truncated
  }
  shifts.value = shiftRows
  notedShifts.value = notedRows
  notes.value = noteRows.filter(n => !putAway.has(n.id))
  crewNotes.value = written.rows
  records.value = uniqueById(r.rows as unknown as RecordRow[])
  trips.value = tripRows
  // When only the plan could not be read, what is known of it stays; the server applies the limit anyway.
  if (!usage.error) routePlan.value = { operatorId, firstDay: historyFirstDay(parsePlanUsage(usage.data)) }
  changes.value = uniqueById(changeRows)
  options.value = new Map((items.data ?? []).map(i => [i.id, Array.isArray(i.options) ? i.options as { value: string, label: unknown }[] : []]))
  truncated.value = s.truncated || r.truncated || tripsTruncated || changesTruncated || written.truncated
  applied.value = range
  await staffNames.load(operatorId, isStale)
  if (isStale()) return
  staffNames.addFrom(records.value)
})

// The engine says when shifts change (server#286). Only the notes are read
// then; the log follows when they are different, or while an overlap goes on
// (whether riders miss the position also depends on the phones of the shifts).
let soon: ReturnType<typeof setTimeout> | undefined
let lastReadAt = 0
watch(loading, () => {
  lastReadAt = Date.now()
}, { immediate: true })
function checkOverlapsSoon() {
  clearTimeout(soon)
  soon = setTimeout(async () => {
    const operatorId = op.currentId.value
    if (!operatorId) return
    if (loading.value) return checkOverlapsSoon()
    // Best effort: a failure keeps what is shown.
    const fresh = await readOverlaps(operatorId).catch(() => null)
    if (!fresh || op.currentId.value !== operatorId || loading.value) return
    if (fresh.some(n => !n.overlap_to) || JSON.stringify(fresh) !== JSON.stringify(notes.value)) void refresh()
  }, SOON_MS)
}
useStaffStream((parts, fresh) => {
  const missed = fresh && Date.now() - lastReadAt >= FRESH_ENOUGH_MS
  if (missed || (!fresh && parts.includes('shifts'))) checkOverlapsSoon()
  if (missed || (!fresh && parts.includes('messages'))) checkCrewNotesSoon()
})
// The notes of the shifts shown, read alone when the crew wrote or deleted one.
let notesSoon: ReturnType<typeof setTimeout> | undefined
// Only the newest read counts: a slower one from before must not bring a
// deleted note back or take a new one away.
let notesRead = 0
const NOTES_RETRY_MS = 30_000
function checkCrewNotesSoon(ms = SOON_MS, again = true) {
  clearTimeout(notesSoon)
  notesSoon = setTimeout(async () => {
    const operatorId = op.currentId.value
    if (!operatorId) return
    if (loading.value) return checkCrewNotesSoon()
    const shown = shifts.value
    const read = ++notesRead
    const fresh = await readCrewNotes(operatorId, shown.map(s => s.id)).catch(() => null)
    if (read !== notesRead || shifts.value !== shown || op.currentId.value !== operatorId) return
    if (fresh) crewNotes.value = fresh.rows
    // Tried once more; after that the next change or the way back online.
    else if (again) checkCrewNotesSoon(NOTES_RETRY_MS, false)
  }, ms)
}
const crewNotesByShift = computed(() => {
  const map = new Map<string, ShiftNote[]>()
  for (const n of crewNotes.value) map.set(n.shift_id, [...(map.get(n.shift_id) ?? []), n])
  return map
})
function crewNoteDeleted(id: string) {
  notesRead++
  crewNotes.value = crewNotes.value.filter(n => n.id !== id)
  checkCrewNotesSoon()
}
onBeforeUnmount(() => {
  clearTimeout(soon)
  clearTimeout(notesSoon)
})

const resolvingId = ref<string | null>(null)
async function resolveOverlap(id: string) {
  resolvingId.value = id
  const { error: err } = await supabase.rpc('resolve_shift_overlap', { p_id: id })
  resolvingId.value = null
  if (err) return notify.error(err)
  putAway.add(id)
  notes.value = notes.value.filter(n => n.id !== id)
  notify.success(t('shiftOverlap.sortedOutNotice'))
}
function overlapLine(note: OverlapNote, otherUserId: string | null): string {
  const { from, to } = overlapTimes(note, op.timezone.value)
  const values = { person: name(otherUserId), from }
  return to ? t('shiftOverlap.withOther', { ...values, to }) : t('shiftOverlap.withOtherOpen', values)
}

function show() {
  if (!rangeValid.value) return
  asked.value = { from: from.value, to: to.value }
  return refresh()
}
/** The day a note is about, when the period shown leaves it out. */
function showDay(iso: string) {
  from.value = to.value = day(iso)
  tab.value = 'shifts'
  return show()
}
// The fields changed but "Show" was not pressed: the list (and export) is for the old range.
const rangeChanged = computed(() => !!applied.value && (applied.value.from !== from.value || applied.value.to !== to.value))

const name = (userId: string | null) => staffNames.label(userId)
// Records keep the option value only; the label comes from the checklist
// while it exists, else (alcohol check) from the template's known options.
const ALCOHOL_METHODS = ['face_to_face', 'video', 'phone']
function optionLabel(itemId: string | null, value: string, key?: string | null): string | null {
  const opt = itemId ? options.value.get(itemId)?.find(o => o.value === value) : undefined
  if (opt) return text(opt.label) || null
  return key === 'method' && ALCOHOL_METHODS.includes(value) ? t(`alcoholMethod.${value}`) : null
}
function tripLabel(trip: TripRow): string {
  const what = trip.kind === 'live'
    ? (text(trip.title) || t('today.liveTrip'))
    : (trip.route ? (trip.route.short_name || text(trip.route.name)) : t('shifts.trip'))
  return `${trip.started_at ? formatClock(trip.started_at, op.timezone.value) : ''} ${what}`.trim()
}
/** A finished trip whose driven route the plan covers. */
const offersRoute = (trip: TripRow) => !!trip.ended_at && (!firstRouteDay.value || trip.service_date >= firstRouteDay.value)
const routesNotCovered = computed(() => shifts.value.some(s => shiftTrips(s).some(trip => trip.ended_at && !offersRoute(trip))))
const firstRouteDayText = computed(() => (firstRouteDay.value
  ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${firstRouteDay.value}T00:00:00Z`))
  : ''))
const shiftRecords = (s: ShiftRow) => records.value.filter(r => r.shift_id === s.id).sort((a, b) => a.checked_at.localeCompare(b.checked_at))
// Per shift, worked out once per load rather than on every render (office#39).
const changesByShift = computed(() => {
  const map = new Map<string, VehicleChangeRow[]>()
  for (const c of changes.value) map.set(c.shift_id, [...(map.get(c.shift_id) ?? []), c])
  for (const [id, list] of map) map.set(id, changesOf(id, list))
  return map
})
const shiftChanges = (s: ShiftRow) => changesByShift.value.get(s.id) ?? []
const tripsByShift = computed(() => new Map(shifts.value.map(s => [s.id, tripsInShift(s, trips.value, now.value, shiftChanges(s))])))
const shiftTrips = (s: ShiftRow) => tripsByShift.value.get(s.id) ?? []
// Two shifts on one bus at the same time: its trips are listed with both (office#189).
const tripsTwice = computed(() => tripsInSeveralShifts([...tripsByShift.value.values()].map(list => list.map(x => x.id))))
// The alcohol check that let the drive start, still linked to an earlier
// shift of the driver (reused within the hour, office#39).
const reusedByShift = computed(() => new Map(shifts.value.map(s => [s.id, reusedAlcoholCheck(s, records.value, shifts.value)])))
const shiftReusedAlcohol = (s: ShiftRow) => reusedByShift.value.get(s.id) ?? null
// Under the bus it is on now, what changed: the bus it started on, or (when
// it changed back to that bus) just that it changed.
function busChangedNote(s: ShiftRow): string | null {
  const list = shiftChanges(s)
  if (list.length === 0) return null
  const first = vehicleSegments(s, list)[0]!
  const same = first.vehicle_id ? first.vehicle_id === s.vehicle_id : first.vehicle_name === s.vehicle_name
  return same ? t('shifts.busChangedBack') : t('shifts.startedOn', { vehicle: first.vehicle_name })
}
const shiftById = (id: string | null) => (id ? shifts.value.find(s => s.id === id) ?? null : null)
// Taken over at the start of a shift, or by someone who changed to this bus (office#39).
const takenOverBy = (s: ShiftRow) => shifts.value.find(x => x.takeover_of === s.id) ?? shiftById(changes.value.find(c => c.takeover_of === s.id)?.shift_id ?? null)
const driverOf = (s: ShiftRow | null) => s?.shift_crew.find(c => c.role === 'driver')?.user_id ?? s?.started_by ?? null
const waiting = computed(() => awaitingConfirmation(records.value))

function changeLine(c: VehicleChangeRow): string {
  const base = { time: clock(c.changed_at), from: c.from_vehicle_name, to: c.to_vehicle_name }
  return c.changed_by ? t('shifts.busChange', { ...base, person: name(c.changed_by) }) : t('shifts.busChangeNoPerson', base)
}
function changeTakeover(c: VehicleChangeRow): string {
  const other = shiftById(c.takeover_of)
  return other ? t('shifts.busChangeTookOver', { person: name(driverOf(other)) }) : t('shifts.busChangeTookOverOther')
}

function endedChip(s: ShiftRow): { label: string, tone: 'primary' | 'unknown' | 'delayed' } {
  if (!s.ended_how) return { label: t('shifts.open'), tone: 'primary' }
  if (s.ended_how === 'automatic') return { label: t('endedHow.automatic'), tone: 'delayed' }
  if (s.ended_how === 'takeover') return { label: t('endedHow.takeover'), tone: 'unknown' }
  return { label: t('endedHow.by_hand'), tone: 'unknown' }
}
const clock = (iso: string | null) => (iso ? formatClock(iso, op.timezone.value) : '')
const day = (iso: string) => dateInTimeZone(new Date(iso), op.timezone.value)

// Confirm a failed check
const confirmingId = ref<string | null>(null)
async function confirm(id: string) {
  confirmingId.value = id
  const { error: err } = await supabase.rpc('confirm_checklist_record', { p_record_id: id })
  confirmingId.value = null
  // Refused (for example the person's own check): say what to do instead.
  if (err?.code === '42501') return notify.info(t('checks.notAllowed'))
  if (err) return notify.error(err)
  notify.success(t('checks.confirmedNotice'))
  await refresh()
}

// CSV export
function csvContext(): CsvContext {
  return {
    timeZone: op.timezone.value,
    locale: locale.value,
    languages: op.languages.value,
    name,
    t: (key: string) => t(key),
    answer: { yes: t('common.yes'), no: t('common.no'), photo: t('checks.photo') },
    optionLabel,
  }
}
// A byte order mark, so Excel opens Japanese text as UTF-8.
const download = (filename: string, csv: string) => downloadText(filename, `\uFEFF${csv}`, 'text/csv;charset=utf-8')
const slug = computed(() => op.operator.value?.slug ?? 'buspilot')
const rangeName = () => (applied.value ? `${applied.value.from}_${applied.value.to}` : 'export')
function exportShifts() {
  const labelled = trips.value.map(x => ({ ...x, label: tripLabel(x) }))
  download(`${slug.value}-shifts-${rangeName()}.csv`, shiftsCsv(shifts.value, labelled, csvContext(), changes.value))
}
function exportChecks(onlyAlcohol: boolean) {
  const list = onlyAlcohol ? records.value.filter(r => r.template === ALCOHOL_TEMPLATE) : records.value
  const sorted = [...list].sort((a, b) => a.checked_at.localeCompare(b.checked_at))
  download(`${slug.value}-${onlyAlcohol ? 'alcohol-checks' : 'checks'}-${rangeName()}.csv`, recordsCsv(sorted, csvContext()))
}
</script>

<template>
  <div>
    <PageHeader :title="t('shifts.title')" :subtitle="t('shifts.subtitle')">
      <v-menu>
        <template #activator="{ props }">
          <v-btn v-bind="props" variant="tonal" prepend-icon="mdi-download" :disabled="loading || !applied || rangeChanged || truncated" data-testid="export-menu">{{ t('shifts.export') }}</v-btn>
        </template>
        <v-list density="compact">
          <v-list-item prepend-icon="mdi-account-clock" :title="t('shifts.exportShifts')" data-testid="export-shifts" @click="exportShifts" />
          <v-list-item prepend-icon="mdi-clipboard-check-outline" :title="t('shifts.exportChecks')" data-testid="export-checks" @click="exportChecks(false)" />
          <v-list-item prepend-icon="mdi-glass-wine" :title="t('shifts.exportAlcohol')" data-testid="export-alcohol" @click="exportChecks(true)" />
        </v-list>
      </v-menu>
    </PageHeader>

    <div class="d-flex flex-wrap align-center ga-3 mb-2">
      <v-text-field v-model="from" type="date" :label="t('shifts.from')" density="compact" hide-details style="max-width: 180px" data-testid="range-from" />
      <v-text-field v-model="to" type="date" :label="t('shifts.to')" density="compact" hide-details style="max-width: 180px" data-testid="range-to" />
      <v-btn variant="tonal" prepend-icon="mdi-refresh" :loading="loading" :disabled="!rangeValid" data-testid="range-apply" @click="show">{{ t('shifts.show') }}</v-btn>
    </div>
    <p class="text-caption text-medium-emphasis mb-4">{{ t('shifts.privacy') }}</p>
    <v-alert v-if="rangeChanged" type="info" variant="tonal" density="compact" class="mb-4" data-testid="range-changed">{{ t('shifts.rangeChanged') }}</v-alert>
    <v-alert v-if="truncated" type="warning" variant="tonal" density="compact" class="mb-4" data-testid="truncated">{{ t('shifts.truncated') }}</v-alert>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>

    <section v-if="waiting.length > 0" class="mb-6" data-testid="awaiting">
      <h2 class="text-subtitle-1 font-weight-bold mb-1 text-error">
        <v-icon icon="mdi-alert-circle" /> {{ t('checks.awaitingTitle', { n: waiting.length }) }}
      </h2>
      <p class="text-body-2 mb-2">{{ t('checks.awaitingText') }}</p>
      <v-card border flat>
        <template v-for="(r, i) in waiting" :key="r.id">
          <v-divider v-if="i > 0" />
          <ChecklistRecordItem :record="r" :name="name" :option-label="optionLabel" :confirming="confirmingId === r.id" @confirm="confirm" />
        </template>
      </v-card>
    </section>

    <ShiftOverlapNotes :notes="notes" :shifts="knownShifts" :listed="shifts" :name="name" :busy-id="resolvingId" @resolve="resolveOverlap" @show-day="showDay" />

    <v-tabs v-model="tab" class="mb-3">
      <v-tab value="shifts" data-testid="tab-shifts">{{ t('shifts.tabShifts', { n: shifts.length }) }}</v-tab>
      <v-tab value="checks" data-testid="tab-checks">{{ t('shifts.tabChecks', { n: records.length }) }}</v-tab>
    </v-tabs>

    <v-window v-model="tab">
      <v-window-item value="shifts">
        <v-alert v-if="routesNotCovered" type="info" variant="tonal" density="compact" class="mb-4" data-testid="routes-plan">
          {{ t('shifts.routesPlan', { date: firstRouteDayText }) }}
          <NuxtLink to="/plan" class="ms-1">{{ t('plan.seePlan') }}</NuxtLink>
        </v-alert>
        <v-card v-for="s in shifts" :key="s.id" border flat class="mb-3" data-testid="shift-card" :data-shift-id="s.id">
          <v-card-item>
            <div class="d-flex flex-wrap align-center ga-2">
              <v-icon icon="mdi-bus" />
              <span class="text-subtitle-1 font-weight-bold">{{ s.vehicle_name }}</span>
              <span v-if="busChangedNote(s)" class="text-body-2 text-medium-emphasis" data-testid="shift-started-on">{{ busChangedNote(s) }}</span>
              <StatusChip :tone="endedChip(s).tone" data-testid="shift-ended">{{ endedChip(s).label }}</StatusChip>
              <v-spacer />
              <span class="tabular text-body-2" data-testid="shift-times">
                {{ day(s.started_at) }} {{ clock(s.started_at) }} – {{ s.ended_at ? (day(s.ended_at) === day(s.started_at) ? clock(s.ended_at) : `${day(s.ended_at)} ${clock(s.ended_at)}`) : t('shifts.now') }}
              </span>
            </div>
          </v-card-item>
          <v-card-text>
            <div v-if="s.bus_screen" class="text-body-2 mb-2 text-medium-emphasis" data-testid="shift-bus-screen">
              <v-icon icon="mdi-tablet" size="small" />
              {{ t('shifts.busScreenStarted') }}
            </div>
            <div v-if="s.started_offline" class="text-body-2 mb-2 text-medium-emphasis" data-testid="shift-started-offline">
              <v-icon icon="mdi-signal-off" size="small" />
              {{ t('shifts.startedOffline') }}
            </div>
            <div v-for="o in overlapsOf(s.id, notes)" :key="o.note.id" class="text-body-2 mb-2" data-testid="shift-overlap-mark">
              <v-icon icon="mdi-account-multiple-outline" size="small" />
              {{ overlapLine(o.note, o.otherUserId) }}
            </div>
            <div v-if="s.takeover_of" class="text-body-2 mb-2" data-testid="shift-handover-from">
              <v-icon icon="mdi-swap-horizontal" size="small" />
              {{ shiftById(s.takeover_of)
                ? t('shifts.tookOverFrom', { person: name(driverOf(shiftById(s.takeover_of))), vehicle: shiftById(s.takeover_of)!.vehicle_name, time: clock(shiftById(s.takeover_of)!.started_at) })
                : t('shifts.tookOver') }}
            </div>
            <div v-if="s.ended_how === 'takeover'" class="text-body-2 mb-2" data-testid="shift-handover-to">
              <v-icon icon="mdi-swap-horizontal" size="small" />
              {{ takenOverBy(s) ? t('shifts.takenOverBy', { person: name(driverOf(takenOverBy(s))), time: clock(s.ended_at) }) : t('shifts.takenOver', { time: clock(s.ended_at) }) }}
            </div>

            <template v-if="shiftChanges(s).length > 0">
              <div class="text-caption text-medium-emphasis">{{ t('shifts.busChanges') }}</div>
              <div v-for="c in shiftChanges(s)" :key="c.id" class="text-body-2 tabular" data-testid="shift-bus-change">
                <v-icon icon="mdi-bus-arrow-right" size="small" />
                {{ changeLine(c) }}<template v-if="c.takeover_of">{{ t('shifts.busChangeSep') }}{{ changeTakeover(c) }}</template>
              </div>
              <div class="mb-2" />
            </template>

            <div class="text-caption text-medium-emphasis">{{ t('shifts.crew') }}</div>
            <div v-for="c in sortedCrew(s.shift_crew)" :key="c.user_id" class="d-flex flex-wrap align-center ga-2 text-body-2" data-testid="crew-member">
              <v-icon :icon="c.role === 'driver' ? 'mdi-steering' : 'mdi-account'" size="small" />
              <span class="font-weight-bold">{{ name(c.user_id) }}</span>
              <span class="text-medium-emphasis">{{ t(`crewRole.${c.role}`) }}</span>
              <v-icon v-if="c.tracking" icon="mdi-crosshairs-gps" size="small" :aria-label="t('shifts.tracking')" :title="t('shifts.tracking')" />
              <span class="tabular text-medium-emphasis">{{ clock(c.joined_at) }}–{{ c.left_at ? clock(c.left_at) : '' }}</span>
            </div>
            <div v-if="s.shift_crew.length === 0" class="text-body-2 text-medium-emphasis">{{ t('shifts.noCrew') }}</div>

            <div class="text-caption text-medium-emphasis mt-2">{{ t('shifts.trips') }}</div>
            <div class="d-flex flex-wrap ga-1" data-testid="shift-trips">
              <template v-for="trip in shiftTrips(s)" :key="trip.id">
                <!-- A finished trip offers the route it drove (office#34), as far back as the plan goes (server#365). -->
                <DrivenRouteMenu v-if="offersRoute(trip)" :trip-id="trip.id" :label="tripLabel(trip)" />
                <v-chip v-else size="small" variant="tonal">{{ tripLabel(trip) }}</v-chip>
              </template>
              <span v-if="shiftTrips(s).length === 0" class="text-body-2 text-medium-emphasis">{{ t('shifts.noTrips') }}</span>
            </div>
            <div v-if="shiftTrips(s).some(trip => tripsTwice.has(trip.id))" class="text-caption text-medium-emphasis" data-testid="shift-trips-twice">{{ t('shifts.tripsTwice') }}</div>

            <template v-if="crewNotesByShift.has(s.id)">
              <div class="text-caption text-medium-emphasis mt-2">{{ t('crewNotes.title') }}</div>
              <ShiftNotes :notes="crewNotesByShift.get(s.id)!" :name="name" @deleted="crewNoteDeleted" @changed="checkCrewNotesSoon(0)" />
            </template>

            <template v-if="shiftRecords(s).length > 0 || shiftReusedAlcohol(s)">
              <div class="text-caption text-medium-emphasis mt-2">{{ t('shifts.checks') }}</div>
              <v-card border flat>
                <template v-if="shiftReusedAlcohol(s)">
                  <div class="text-body-2 text-medium-emphasis px-3 pt-3" data-testid="shift-reused-alcohol">
                    <v-icon icon="mdi-link-variant" size="small" /> {{ t('shifts.reusedAlcohol') }}
                  </div>
                  <ChecklistRecordItem :record="shiftReusedAlcohol(s)!" :name="name" :option-label="optionLabel" :confirming="confirmingId === shiftReusedAlcohol(s)!.id" @confirm="confirm" />
                </template>
                <template v-for="(r, i) in shiftRecords(s)" :key="r.id">
                  <v-divider v-if="i > 0 || shiftReusedAlcohol(s)" />
                  <ChecklistRecordItem :record="r" :name="name" :option-label="optionLabel" :confirming="confirmingId === r.id" @confirm="confirm" />
                </template>
              </v-card>
            </template>
          </v-card-text>
        </v-card>
        <EmptyState v-if="!loading && shifts.length === 0" icon="mdi-account-clock" :title="t('shifts.empty')" :text="t('shifts.emptyText')" />
      </v-window-item>

      <v-window-item value="checks">
        <v-card v-if="records.length > 0" border flat>
          <template v-for="(r, i) in records" :key="r.id">
            <v-divider v-if="i > 0" />
            <ChecklistRecordItem :record="r" :name="name" :option-label="optionLabel" :confirming="confirmingId === r.id" @confirm="confirm" />
          </template>
        </v-card>
        <EmptyState v-else-if="!loading" icon="mdi-clipboard-check-outline" :title="t('checks.empty')" />
      </v-window-item>
    </v-window>
  </div>
</template>
