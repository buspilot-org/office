<script setup lang="ts">
// Trip history across days (office#17): the finished trips with the times at
// their stops, for example to tell a parent when the bus was at a stop
// yesterday. Owners and editors only (RLS and the page roles), never riders.
// It names no driver: that is in the shift log.
import type { Database } from '~/types/database.types'
import type { HistoryRow, HistoryStop } from '~/utils/tripHistory'

definePageMeta({ roles: ['owner', 'editor'] })

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()

const todayLocal = computed(() => dateInTimeZone(new Date(), op.timezone.value))
const from = ref(daysBefore(todayLocal.value, 6))
const to = ref(todayLocal.value)
// The first day the plan can look up (server#365), for the operator it was
// read for. The database applies the limit; here it only explains it. Null
// without a limit, on an older server, or when the plan could not be read.
const plan = shallowRef<{ operatorId: string, firstDay: string | null } | null>(null)
const firstDay = computed(() => (plan.value?.operatorId === op.currentId.value ? plan.value.firstDay : null))
const rangeValid = computed(() => /^\d{4}-\d{2}-\d{2}$/.test(from.value) && /^\d{4}-\d{2}-\d{2}$/.test(to.value) && from.value <= to.value)
// "Show" then starts at the plan's first day (and learns of a new plan).
const tooEarly = computed(() => rangeValid.value && !!firstDay.value && from.value < firstDay.value)

const loaded = shallowRef<{ operatorId: string, from: string, to: string, rows: HistoryRow[], truncated: boolean } | null>(null)
// Never another operator's trips, also when reading this one's failed.
const current = computed(() => (loaded.value?.operatorId === op.currentId.value ? loaded.value : null))
const rows = computed(() => current.value?.rows ?? [])
const stopNames = shallowRef<Map<string, unknown>>(new Map())

const SELECT = 'id, trip_instance_id, kind, service_date, status, title, route_id, vehicle_id, vehicle_name, started_at, ended_at, stops, route(name, short_name), trip_pattern(name)'
// Each trip carries its stops (about 4 kB): fewer than other lists at once.
const MAX_ROWS = 3 * PAGE_SIZE

const { loading, error, refresh } = useOperatorLoader(async (operatorId, isStale) => {
  if (!rangeValid.value) return
  const asked = { from: from.value, to: to.value }
  const readTrips = (range: { from: string, to: string }) => fetchAllPages((a, b) => supabase
    .from('trip_track')
    .select(SELECT)
    .eq('operator_id', operatorId)
    .gte('service_date', range.from)
    .lte('service_date', range.to)
    .order('service_date', { ascending: false })
    .order('started_at', { ascending: false })
    .order('id')
    .range(a, b), MAX_ROWS)
  const [askedTrips, list, usage] = await Promise.all([
    readTrips(asked),
    cachedStops(supabase, operatorId, { routes: false }),
    supabase.rpc('operator_plan_usage', { p_operator_id: operatorId }),
  ])
  if (isStale()) return
  // When only the plan could not be read, what is known of it stays.
  if (!usage.error) plan.value = { operatorId, firstDay: historyFirstDay(parsePlanUsage(usage.data)) }
  const first = firstDay.value
  let range = asked
  let found = askedTrips
  if (first && asked.from < first) {
    // The days before the plan's first one came back empty: show the period
    // that was really looked up. A period all before it: the plan's days.
    // Today as of now: the page may have been open since yesterday.
    const today = dateInTimeZone(new Date(), op.timezone.value)
    range = { from: first, to: asked.to >= first ? asked.to : today >= first ? today : first }
    if (asked.to < first) {
      found = await readTrips(range)
      if (isStale()) return
    }
    // Unless the person is choosing another period meanwhile.
    if (from.value === asked.from && to.value === asked.to) {
      from.value = range.from
      to.value = range.to
    }
  }
  stopNames.value = new Map(list.stops.map(s => [s.id, s.name]))
  loaded.value = {
    operatorId,
    ...range,
    rows: uniqueById(found.rows).map(r => ({ ...r, stops: readHistoryStops(r.stops) })),
    truncated: found.truncated,
  }
  shown.value = STEP
})
const rangeChanged = computed(() => !!current.value && (current.value.from !== from.value || current.value.to !== to.value))

// Filters: what occurs in the period, and what is chosen (a choice stays when
// the period changes, so "no trip at this stop" is an answer too).
const routeId = ref<string | null>(null)
const vehicle = ref<string | null>(null)
const stopId = ref<string | null>(null)
watch(op.currentId, () => {
  routeId.value = vehicle.value = stopId.value = null
})
const titles = new Map<string, string>()
const routeName = (r: HistoryRow['route']) => (r ? [r.short_name, text(r.name)].filter(Boolean).join(' ') : '')
const stopName = (id: string | null) => (id && stopNames.value.has(id) ? text(stopNames.value.get(id)) : '') || t('history.unknownStop')
function options(entries: (readonly [string, string])[], chosen: string | null) {
  for (const [id, title] of entries) titles.set(id, title)
  const all = new Map(entries)
  if (chosen && !all.has(chosen)) all.set(chosen, titles.get(chosen) ?? '')
  return [...all].map(([value, title]) => ({ value, title })).sort((a, b) => a.title.localeCompare(b.title, locale.value, { numeric: true }))
}
const routeItems = computed(() => options(rows.value.flatMap(r => (r.route_id ? [[r.route_id, routeName(r.route) || t('shifts.trip')] as const] : [])), routeId.value))
const vehicleItems = computed(() => options(rows.value.map(r => [vehicleKey(r), r.vehicle_name] as const), vehicle.value))
const stopItems = computed(() => options(rows.value.flatMap(r => r.stops.flatMap(s => (s.stopId ? [[s.stopId, stopName(s.stopId)] as const] : []))), stopId.value))

const filtered = computed(() => filterHistory(rows.value, { routeId: routeId.value, vehicle: vehicle.value, stopId: stopId.value }))
// Long periods: a part at a time, so the page stays quick.
const STEP = 100
const shown = ref(STEP)
watch([routeId, vehicle, stopId], () => {
  shown.value = STEP
})
const days = computed(() => historyDays(filtered.value.slice(0, shown.value)))

/** The time; after midnight of the service date it says so. */
function clock(iso: string, r: HistoryRow): string {
  const time = formatClock(iso, op.timezone.value)
  return dateInTimeZone(new Date(iso), op.timezone.value) > r.service_date ? t('history.nextDay', { time }) : time
}
function tripName(r: HistoryRow): string {
  if (r.kind === 'live') return text(r.title) || routeName(r.route) || t('today.liveTrip')
  return [routeName(r.route) || t('shifts.trip'), r.trip_pattern?.name].filter(Boolean).join(' · ')
}
/** "7:52 arrived, 7:53 left", or what else is known. */
function stopTimes(s: HistoryStop, r: HistoryRow): string {
  const result = stopResult(s, r.status)
  if (result === 'passed') return t('history.passed', { time: clock(s.passedAt!, r) })
  if (result !== 'stopped') return t(`history.results.${result}`)
  const parts = [
    s.arrivedAt ? t('history.arrived', { time: clock(s.arrivedAt, r) }) : null,
    s.departedAt ? t('history.departed', { time: clock(s.departedAt, r) }) : null,
  ].filter(Boolean)
  return parts.join(' ')
}
const atStop = (r: HistoryRow) => r.stops.filter(s => s.stopId === stopId.value).map(s => stopTimes(s, r)).join(' / ')
const formatDay = (date: string, dateStyle: 'full' | 'long') => new Intl.DateTimeFormat(locale.value, { dateStyle, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
const dayTitle = (date: string) => formatDay(date, 'full')

function exportCsv() {
  if (!current.value) return
  const csv = historyCsv(filtered.value, stopId.value, { timeZone: op.timezone.value, t: key => t(key), tripName, stopName })
  // A byte order mark, so Excel opens Japanese text as UTF-8.
  downloadText(`${op.operator.value?.slug ?? 'buspilot'}-trips-${current.value.from}_${current.value.to}.csv`, `\uFEFF${csv}`, 'text/csv;charset=utf-8')
}
</script>

<template>
  <div>
    <PageHeader :title="t('history.title')" :subtitle="t('history.subtitle')">
      <v-btn variant="tonal" prepend-icon="mdi-download" :disabled="loading || rangeChanged || !!current?.truncated || filtered.length === 0" data-testid="history-export" @click="exportCsv">{{ t('shifts.export') }}</v-btn>
    </PageHeader>

    <div class="d-flex flex-wrap align-center ga-3 mb-3">
      <v-text-field v-model="from" type="date" :min="firstDay ?? undefined" :label="t('shifts.from')" density="compact" hide-details style="max-width: 180px" data-testid="range-from" />
      <v-text-field v-model="to" type="date" :min="firstDay ?? undefined" :label="t('shifts.to')" density="compact" hide-details style="max-width: 180px" data-testid="range-to" />
      <v-btn variant="tonal" prepend-icon="mdi-refresh" :loading="loading" :disabled="!rangeValid" data-testid="range-apply" @click="refresh">{{ t('shifts.show') }}</v-btn>
    </div>
    <div class="d-flex flex-wrap ga-3 mb-2">
      <v-autocomplete v-model="routeId" :items="routeItems" :label="t('history.allRoutes')" clearable density="compact" hide-details style="min-width: 200px; max-width: 320px" data-testid="history-route" />
      <v-autocomplete v-model="vehicle" :items="vehicleItems" :label="t('history.allVehicles')" clearable density="compact" hide-details style="min-width: 200px; max-width: 320px" data-testid="history-vehicle" />
      <v-autocomplete v-model="stopId" :items="stopItems" :label="t('history.allStops')" clearable density="compact" hide-details style="min-width: 200px; max-width: 320px" data-testid="history-stop" />
    </div>
    <p class="text-caption text-medium-emphasis mb-4">{{ t('history.note') }}</p>
    <v-alert v-if="firstDay" type="info" variant="tonal" density="compact" class="mb-4" data-testid="history-plan">
      {{ t('history.planDays', { date: formatDay(firstDay, 'long') }) }}
      <NuxtLink to="/plan" class="ms-1">{{ t('plan.seePlan') }}</NuxtLink>
    </v-alert>
    <v-alert v-if="tooEarly" type="info" variant="tonal" density="compact" class="mb-4" data-testid="range-too-early">{{ t('history.tooEarly', { date: formatDay(firstDay!, 'long') }) }}</v-alert>
    <v-alert v-if="!rangeValid" type="info" variant="tonal" density="compact" class="mb-4" data-testid="range-invalid">{{ t('history.rangeInvalid') }}</v-alert>
    <v-alert v-if="rangeChanged && !tooEarly" type="info" variant="tonal" density="compact" class="mb-4" data-testid="range-changed">{{ t('shifts.rangeChanged') }}</v-alert>
    <v-alert v-if="current?.truncated" type="warning" variant="tonal" density="compact" class="mb-4" data-testid="truncated">{{ t('shifts.truncated') }}</v-alert>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>

    <section v-for="day in days" :key="day.date" class="mb-5" data-testid="history-day">
      <h2 class="text-subtitle-1 font-weight-bold mb-2">{{ dayTitle(day.date) }}</h2>
      <v-expansion-panels variant="accordion" multiple>
        <v-expansion-panel v-for="r in day.rows" :key="r.id" data-testid="history-trip">
          <v-expansion-panel-title>
            <div class="d-flex flex-wrap align-center ga-2">
              <span class="tabular">{{ clock(r.started_at, r) }}–{{ endRecorded(r) ? clock(r.ended_at, r) : '' }}</span>
              <span class="font-weight-bold">{{ tripName(r) }}</span>
              <span class="text-medium-emphasis"><v-icon icon="mdi-bus" size="small" /> {{ r.vehicle_name }}</span>
              <StatusChip v-if="r.status === 'cancelled'" tone="unknown">{{ t('history.cancelled') }}</StatusChip>
              <StatusChip v-else-if="!endRecorded(r)" tone="unknown">{{ t('history.endUnknown') }}</StatusChip>
              <span v-if="stopId" class="tabular font-weight-bold text-primary" data-testid="history-at-stop">{{ stopName(stopId) }} {{ atStop(r) }}</span>
            </div>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <ol v-if="r.stops.length > 0" class="pl-6">
              <li v-for="s in r.stops" :key="s.sequence" class="text-body-2 py-1" data-testid="history-stop-row">
                {{ stopName(s.stopId) }}
                <span class="tabular ml-2" :class="{ 'text-medium-emphasis': stopResult(s, r.status) !== 'stopped' }">{{ stopTimes(s, r) }}</span>
              </li>
            </ol>
            <p v-else class="text-body-2 text-medium-emphasis">{{ t('history.noStops') }}</p>
            <!-- The route it drove (office#34). -->
            <DrivenRouteMenu v-if="r.trip_instance_id" :trip-id="r.trip_instance_id" :label="`${tripName(r)} ${r.service_date}`" :text="t('drivenRoute.menu')" class="mt-2" />
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </section>
    <v-btn v-if="filtered.length > shown" variant="tonal" data-testid="history-more" @click="shown += STEP">{{ t('history.more', { n: filtered.length - shown }) }}</v-btn>
    <EmptyState v-if="!loading && current && filtered.length === 0" icon="mdi-history" :title="t('history.empty')" :text="rows.length > 0 ? t('history.emptyFilter') : t('history.emptyText')" />
  </div>
</template>
