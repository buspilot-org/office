<script setup lang="ts">
// Route detail: patterns, stops in pattern order (a stop served twice is
// listed twice), the map, and QR codes for public places (office#40). The
// stops of a pattern are picked from the operator's stops (office#50,
// PatternStopsDialog); the stops themselves are changed on the Stops page.
// Patterns no longer used (archived, office#55) are hidden until staff ask
// to see them, and can be used again from there. Their shapes and stops are
// read only then (office#118). Patterns of an old timetable that is over
// (office#234) are hidden with them; those of the next one say from when.
import type { Database } from '~/types/database.types'
import type { MapStop } from '~/components/RouteMap.vue'

definePageMeta({ roles: ['owner', 'editor'] })

type T = Database['public']['Tables']
type RouteRow = T['route']['Row']
type PatternRow = T['trip_pattern']['Row'] & {
  shape: { geom: unknown } | null
  pattern_stop: (T['pattern_stop']['Row'] & { stop: { id: string, name: unknown } | null })[]
}

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const routeParam = useRoute()
const op = useOperator()
const text = useText()
const { today: todayNow, day, nameWithDays } = usePatternDays()

const route = shallowRef<RouteRow | null>(null)
const patterns = shallowRef<PatternRow[]>([])
const locations = ref(new Map<string, LngLat>())
// ?pattern= and ?check= (a recorded drive) from a link, e.g. on Today or the schedule.
const queryId = (key: string) => (typeof routeParam.query[key] === 'string' ? routeParam.query[key] : null)
const selected = ref<string | null>(queryId('pattern'))
const dialog = ref(false)
const patternDialog = ref(false)
const editingPattern = ref<PatternRow | null>(null)
const showArchived = ref(false)
const restoring = ref(false)
const notify = useNotify()
/** The operator's day when the page was read. */
const today = ref(todayNow())
const id = computed(() => String(routeParam.params.id))

// Patterns in use come with their shape and stops; archived ones with
// their own columns only, until "show archived" is on.
const PATTERN_DETAILS = '*, shape(geom), pattern_stop(*, stop(id, name))'
function patternsQuery(operatorId: string, archived: boolean, details: boolean) {
  const q = supabase.from('trip_pattern').select(details ? PATTERN_DETAILS : '*').eq('route_id', id.value).eq('operator_id', operatorId)
  return (archived ? q.not('archived_at', 'is', null) : q.is('archived_at', null)).order('name')
}
function patternRows(data: unknown): PatternRow[] {
  return ((data ?? []) as Partial<PatternRow>[]).map(pt => ({
    ...pt as T['trip_pattern']['Row'],
    shape: pt.shape ?? null,
    pattern_stop: [...pt.pattern_stop ?? []].sort((a, b) => a.stop_sequence - b.stop_sequence),
  }))
}
async function stopLocations(stopIds: string[]): Promise<Map<string, LngLat>> {
  const map = new Map<string, LngLat>()
  if (stopIds.length === 0) return map
  const loc = await supabase.from('stop_location').select('id, location').in('id', stopIds)
  if (loc.error) throw loc.error
  for (const row of loc.data) {
    const g = tryParseWkb(row.location)
    if (row.id && g?.type === 'Point') map.set(row.id, g.coordinates)
  }
  return map
}
const stopIdsOf = (list: PatternRow[]) => [...new Set(list.flatMap(pt => pt.pattern_stop.map(ps => ps.stop_id)))]
/** True once the archived patterns' shapes and stops are read. */
const archivedDetails = ref(false)
const loadingArchived = ref(false)
// A newer page load makes a running read of the archived patterns stale.
let archivedRun = 0

const { loading, error, reload } = useOperatorLoader(async (operatorId, isStale) => {
  const withArchived = showArchived.value
  const [r, p, a] = await Promise.all([
    supabase.from('route').select('*').eq('id', id.value).eq('operator_id', operatorId).maybeSingle(),
    patternsQuery(operatorId, false, true),
    patternsQuery(operatorId, true, withArchived),
  ])
  if (isStale()) return
  if (r.error) throw r.error
  if (p.error) throw p.error
  if (a.error) throw a.error
  route.value = r.data
  today.value = todayNow()
  // In use first, each part in the database's name order.
  patterns.value = [...patternRows(p.data), ...patternRows(a.data)]
  archivedDetails.value = withArchived
  archivedRun++
  loadingArchived.value = false
  showLinked()
  pickVisible()

  const map = await stopLocations(stopIdsOf(patterns.value))
  if (isStale()) return
  locations.value = map
  // Switched on while this load was running without them.
  if (showArchived.value && !archivedDetails.value) void loadArchived(true)
})

/** The archived patterns' shapes and stops, read when staff ask to see them. */
async function loadArchived(fromLoad = false) {
  const operatorId = op.currentId.value
  // During a page load the loader reads them itself once it is done.
  if (!operatorId || (loading.value && !fromLoad) || archivedDetails.value || loadingArchived.value || archivedCount.value === 0) return
  const mine = ++archivedRun
  loadingArchived.value = true
  try {
    const { data, error: err } = await patternsQuery(operatorId, true, true)
    if (err) throw err
    const archived = patternRows(data)
    const more = await stopLocations(stopIdsOf(archived).filter(s => !locations.value.has(s)))
    if (mine !== archivedRun || op.currentId.value !== operatorId) return
    patterns.value = [...patterns.value.filter(pt => !pt.archived_at), ...archived]
    locations.value = new Map([...locations.value, ...more])
    archivedDetails.value = true
    pickVisible()
  }
  catch (err) {
    if (mine === archivedRun) notify.error(err)
  }
  finally {
    if (mine === archivedRun) loadingArchived.value = false
  }
}

const archivedCount = computed(() => patterns.value.filter(p => p.archived_at).length)
// Today's first, then upcoming ones; ended and archived ones (when shown) after them.
const sorted = computed(() => byUse(patterns.value, today.value))
const used = computed(() => sorted.value.filter(p => inUse(p, today.value)))
const hiddenCount = computed(() => patterns.value.length - used.value.length)
const shown = computed(() => (showArchived.value ? sorted.value : used.value))
/** A link to a pattern that is over: shown at first, until staff hide it. */
let linked = queryId('pattern')
function showLinked() {
  const pt = patterns.value.find(p => p.id === linked)
  linked = null
  if (pt && patternUse(pt, today.value) === 'over') showArchived.value = true
}
function pickVisible() {
  if (!shown.value.some(pt => pt.id === selected.value)) selected.value = shown.value[0]?.id ?? null
}
watch(showArchived, (on) => {
  pickVisible()
  if (on) void loadArchived()
})
/** An archived pattern on screen whose stops are still being read. */
const waitingArchived = computed(() => !!pattern.value?.archived_at && !archivedDetails.value)
const pattern = computed(() => shown.value.find(p => p.id === selected.value) ?? null)
const use = computed(() => (pattern.value ? patternUse(pattern.value, today.value) : null))
const TAB_ICONS = { now: undefined, later: 'mdi-calendar-start', over: 'mdi-calendar-end', archived: 'mdi-archive-outline' }
const line = computed<LngLat[] | null>(() => {
  const g = tryParseWkb(pattern.value?.shape?.geom)
  return g?.type === 'LineString' ? g.coordinates : null
})
const mapStops = computed<MapStop[]>(() =>
  // Stops without a location too: they still decide which stops are the
  // first and last (the map draws no marker for them).
  (pattern.value?.pattern_stop ?? []).map(ps => ({
    sequence: ps.stop_sequence,
    name: text(ps.stop?.name),
    coordinates: locations.value.get(ps.stop_id) ?? null,
    stopId: ps.stop_id,
  })),
)
const visitCount = computed(() => {
  const counts = new Map<string, number>()
  for (const ps of pattern.value?.pattern_stop ?? []) counts.set(ps.stop_id, (counts.get(ps.stop_id) ?? 0) + 1)
  return counts
})
// 始発 / 終点 next to the first and last stop, as on the map. On a loop the
// same stop is both; each row still says which end it is.
function endTag(index: number): 'start' | 'destination' | null {
  const n = pattern.value?.pattern_stop.length ?? 0
  if (n === 0) return null
  if (index === 0) return 'start'
  return index === n - 1 ? 'destination' : null
}
// Each stop once, in the order of the patterns in use, for the QR codes
// card: today's, then those only the next timetable has (riders do not see
// archived patterns, and an ended one serves no stop).
const routeStops = computed(() => {
  const seen = new Map<string, { id: string, name: unknown }>()
  for (const pt of used.value) {
    for (const ps of pt.pattern_stop) {
      if (ps.stop && !seen.has(ps.stop.id)) seen.set(ps.stop.id, { id: ps.stop.id, name: ps.stop.name })
    }
  }
  return [...seen.values()]
})
function editStops(p: PatternRow | null) {
  editingPattern.value = p
  patternDialog.value = true
}
async function patternDeleted() {
  selected.value = null
  await reload()
}
async function patternSaved(patternId: string) {
  selected.value = patternId
  await reload()
}
async function patternArchived() {
  selected.value = null
  await reload()
}
/** Use an archived pattern again (server#78: nothing else changes). */
async function useAgain(p: PatternRow) {
  restoring.value = true
  try {
    const { data, error } = await supabase.from('trip_pattern').update({ archived_at: null }).eq('id', p.id).select('id')
    if (error) throw error
    if (data.length === 0) notify.info(t('patterns.alreadyGone'))
    // Its days are over (office#234): it stays among the hidden ones, so keep them on screen.
    const over = patternUse({ ...p, archived_at: null }, todayNow()) === 'over'
    if (data.length > 0) notify.success(t(over ? 'patterns.inUseAgainOver' : 'patterns.inUseAgain'))
    selected.value = p.id
    showArchived.value = over
    await reload()
  }
  catch (err) {
    notify.error(err)
  }
  finally {
    restoring.value = false
  }
}

const visibility = computed(() => route.value?.visibility ?? op.operator.value?.default_visibility ?? 'invited_eta')
</script>

<template>
  <div>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/routes" class="mb-2 px-0">{{ t('routes.title') }}</v-btn>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <EmptyState v-if="!loading && !route && !error" icon="mdi-map-marker-question" :title="t('routes.notFound')" />

    <template v-if="route">
      <PageHeader :title="text(route.name)" :subtitle="`${t(`visibility.${visibility}`)}${route.active ? '' : ` · ${t('routes.inactive')}`}`">
        <v-btn variant="tonal" prepend-icon="mdi-pencil" @click="dialog = true">{{ t('common.edit') }}</v-btn>
      </PageHeader>

      <EmptyState
        v-if="shown.length === 0"
        icon="mdi-map-marker-plus"
        :title="hiddenCount > 0 ? t('patterns.noneInUse') : t('routes.noPatterns')"
        :text="hiddenCount > 0 ? t('patterns.noneInUseText') : t('routes.noPatternsText')"
      >
        <v-btn color="primary" prepend-icon="mdi-map-marker-plus" class="mt-2" data-testid="pick-stops" @click="editStops(null)">{{ t('patterns.pickStops') }}</v-btn>
      </EmptyState>

      <template v-else>
        <div class="d-flex flex-wrap align-center ga-2 mb-4">
          <v-tabs v-if="shown.length > 1" v-model="selected" class="flex-grow-1">
            <v-tab v-for="p in shown" :key="p.id" :value="p.id" :prepend-icon="TAB_ICONS[patternUse(p, today)]">{{ nameWithDays(p) }}</v-tab>
          </v-tabs>
          <h2 v-else class="text-subtitle-1 flex-grow-1">{{ pattern ? nameWithDays(pattern) : '' }}</h2>
          <v-btn variant="tonal" prepend-icon="mdi-map-marker-multiple" data-testid="edit-stops" :disabled="waitingArchived" @click="editStops(pattern)">{{ t('patterns.editStops') }}</v-btn>
          <v-btn variant="text" prepend-icon="mdi-plus" data-testid="new-pattern" @click="editStops(null)">{{ t('patterns.new') }}</v-btn>
        </div>

        <v-alert v-if="pattern?.archived_at" type="info" variant="tonal" icon="mdi-archive-outline" class="mb-4" data-testid="pattern-archived">
          <div class="d-flex flex-wrap align-center ga-2">
            <span class="flex-grow-1">{{ t('patterns.archivedNote') }}</span>
            <v-btn color="primary" variant="flat" prepend-icon="mdi-restore" :loading="restoring" data-testid="pattern-use-again" @click="useAgain(pattern)">{{ t('patterns.useAgain') }}</v-btn>
          </div>
        </v-alert>

        <v-alert v-else-if="pattern && use === 'over'" type="info" variant="tonal" icon="mdi-calendar-end" class="mb-4" data-testid="pattern-over">
          {{ t('patterns.overNote', { day: day(lastDay(pattern)!) }) }}
          <NuxtLink :to="{ path: '/schedule', query: { pattern: pattern.id } }" class="ms-1">{{ t('patterns.openSchedule') }}</NuxtLink>
        </v-alert>
        <v-alert v-else-if="pattern && use === 'later'" type="info" variant="tonal" icon="mdi-calendar-start" class="mb-4" data-testid="pattern-later">
          {{ t('patterns.laterNote', { day: day(pattern.valid_from!) }) }}
        </v-alert>

        <RouteLineCard
          :route-id="route.id"
          :patterns="patterns"
          :pattern="pattern"
          :color="route.color"
          :check="queryId('check')"
          @changed="reload"
        />

        <v-row>
          <v-col cols="12" lg="5">
            <v-card border flat>
              <v-progress-linear v-if="waitingArchived && loadingArchived" indeterminate color="primary" />
              <div v-else-if="waitingArchived" class="text-body-2 text-medium-emphasis pa-3" data-testid="archived-not-loaded">{{ t('patterns.archivedNotLoaded') }}</div>
              <v-table density="compact" data-testid="pattern-stops">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{{ t('routes.stop') }}</th>
                    <th>{{ t('routes.arrival') }}</th>
                    <th>{{ t('routes.departure') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(ps, i) in pattern?.pattern_stop ?? []" :key="ps.stop_sequence">
                    <td class="tabular">{{ ps.stop_sequence }}</td>
                    <td>
                      <NuxtLink :to="`/stops?stop=${ps.stop_id}`" class="text-decoration-none">{{ text(ps.stop?.name) }}</NuxtLink>
                      <v-chip v-if="endTag(i)" size="x-small" color="primary" variant="tonal" class="ml-1" :data-testid="`end-${endTag(i)}`">
                        {{ t(`routes.${endTag(i)}`) }}
                      </v-chip>
                      <v-chip v-if="(visitCount.get(ps.stop_id) ?? 0) > 1" size="x-small" class="ml-1" prepend-icon="mdi-repeat">
                        {{ t('routes.servedTwice') }}
                      </v-chip>
                      <v-icon v-if="!locations.has(ps.stop_id)" icon="mdi-map-marker-off" size="small" :title="t('routes.noLocation')" />
                    </td>
                    <td class="tabular">{{ t('routes.minutesOffset', { n: formatOffset(ps.arrival_offset) }) }}</td>
                    <td class="tabular">{{ t('routes.minutesOffset', { n: formatOffset(ps.departure_offset) }) }}</td>
                  </tr>
                </tbody>
              </v-table>
            </v-card>
            <div class="text-caption text-medium-emphasis mt-2">{{ t('routes.offsetsHint') }}</div>
          </v-col>
          <v-col cols="12" lg="7">
            <ClientOnly>
              <RouteMap :line="line" :stops="mapStops" :color="route.color" />
            </ClientOnly>
            <div v-if="!line && pattern?.archived_at && !waitingArchived" class="text-caption text-medium-emphasis mt-2">{{ t('routes.noShape') }}</div>
          </v-col>
        </v-row>
      </template>

      <div v-if="hiddenCount > 0" class="mt-2 mb-4">
        <v-switch
          v-model="showArchived"
          color="primary"
          density="compact"
          hide-details
          inset
          :label="t('patterns.showArchived', { n: hiddenCount })"
          data-testid="show-archived"
        />
      </div>

      <PublicQrCard :route-id="route.id" :route-name="route.name" :stops="routeStops" :visibility="visibility" :active="route.active" />
      <ReadableLinksCard :route-id="route.id" :route-name="route.name" :stops="routeStops" :visibility="visibility" :active="route.active" />

      <RouteDialog v-model="dialog" :route="route" @saved="reload" />
      <PatternStopsDialog
        v-model="patternDialog"
        :route-id="route.id"
        :pattern="editingPattern"
        :default-name="t('patterns.defaultName', { n: patterns.length + 1 })"
        @saved="patternSaved"
        @deleted="patternDeleted"
        @archived="patternArchived"
      />
    </template>
  </div>
</template>
