<script setup lang="ts">
// The stops of one route pattern, in order, with their times (office#50).
// Stops are picked from the operator's stops: on the map, or from the list
// of stops nearest to the last one on the route (or to the map's centre).
// A new stop can be made here too; StopDialog names existing stops close by
// and offers to take one of them instead.
//
// Saving sends the name and the whole list in one call (server RPC
// save_pattern_stops, office#57): one transaction, so a failed save changes
// nothing and the dialog keeps the list. Kept rows send the number they had
// when loaded; the server renumbers 1, 2, 3 … and refuses what a running
// trip cannot take (utils/stops.ts, patternSaveError).
import type { Database } from '~/types/database.types'
import type { StopItem } from '~/utils/stopList'
import type { EditedPatternStop, PatternSaveError, SavedPatternStop } from '~/utils/stops'

type SaveArgs = Database['public']['Functions']['save_pattern_stops']['Args']

export interface EditablePattern {
  id: string
  name: string
  /** As loaded: a save after someone else's is refused (server 40001). */
  updated_at: string
  archived_at: string | null
  pattern_stop: SavedPatternStop[]
}

interface Row extends EditedPatternStop {
  /** Stable key for the list while rows move. */
  key: number
  minutes: number | string
  /** The minutes shown when loaded: unchanged, the saved seconds stay exact. */
  loadedMinutes: number | null
}

const props = defineProps<{
  routeId: string
  /** Null: a new pattern for the route. */
  pattern: EditablePattern | null
  /** Suggested name for a new pattern. */
  defaultName: string
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [patternId: string], deleted: [], archived: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()

const name = ref('')
const rows = ref<Row[]>([])
const stops = shallowRef<StopItem[]>([])
const loadError = ref<string | null>(null)
const candidate = ref<string | null>(null)
const center = ref<LngLat | null>(null)
const busy = ref(false)
/** Why the last save was refused (nothing was saved); shown above the buttons. */
const saveProblem = ref<PatternSaveError | null>(null)
const stopDialog = ref(false)
const map = ref<{ resize: () => void, fitAll: () => void } | null>(null)
let nextKey = 0

async function loadAll() {
  if (!op.currentId.value) return
  loadError.value = null
  try {
    // The routes that serve each stop are not shown here (office#118).
    stops.value = (await cachedStops(supabase, op.currentId.value, { routes: false })).stops
  }
  catch (err) {
    loadError.value = err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : String(err)
  }
}

watch(open, (isOpen) => {
  if (!isOpen) return
  name.value = props.pattern?.name ?? props.defaultName
  rows.value = (props.pattern?.pattern_stop ?? []).map(ps => ({
    key: nextKey++,
    from: ps.stop_sequence,
    stop_id: ps.stop_id,
    arrival_offset: ps.arrival_offset,
    departure_offset: ps.departure_offset,
    minutes: Math.round(ps.arrival_offset / 6) / 10,
    loadedMinutes: Math.round(ps.arrival_offset / 6) / 10,
  }))
  candidate.value = null
  saveProblem.value = null
  loadAll()
}, { immediate: true })

const byId = computed(() => new Map(stops.value.map(s => [s.id, s])))
const stopName = (id: string) => text(byId.value.get(id)?.name) || '—'
const mapStops = computed(() => stops.value.map(s => ({ id: s.id, name: text(s.name), coordinates: s.coordinates })))
const onList = computed(() => [...new Set(rows.value.map(r => r.stop_id))])

/** Times from the minute fields; the time spent at a stop (departure − arrival) stays as it was. */
const edited = computed<EditedPatternStop[]>(() => rows.value.map((r) => {
  const n = Number(r.minutes)
  const arrival = r.minutes === '' || !Number.isFinite(n)
    ? -1
    : r.loadedMinutes !== null && n === r.loadedMinutes ? r.arrival_offset : Math.round(n * 60)
  const dwell = Math.max(0, r.departure_offset - r.arrival_offset)
  return { from: r.from, stop_id: r.stop_id, arrival_offset: arrival, departure_offset: arrival + dwell }
}))
// A stop deleted meanwhile (shown as —) cannot be saved: the server refuses it.
const problems = computed(() => [
  ...patternProblems(edited.value),
  ...(stops.value.length > 0 && rows.value.some(r => !byId.value.has(r.stop_id)) ? ['stopGone' as const] : []),
])
const valid = computed(() => !!name.value.trim() && problems.value.length === 0 && !loadError.value)

/** Nearest first: to the last stop on the list, else to where the map looks. */
const anchor = computed<LngLat | null>(() => {
  for (let i = rows.value.length - 1; i >= 0; i--) {
    const c = byId.value.get(rows.value[i]!.stop_id)?.coordinates
    if (c) return c
  }
  return center.value
})
// Without the last stop on the list: the same stop twice in a row is no route.
const nearest = computed(() => byDistance(stops.value.filter(s => s.id !== rows.value.at(-1)?.stop_id), anchor.value).slice(0, 8))

function add(id: string) {
  const last = rows.value.at(-1)
  const minutes = last ? last.minutes : 0
  rows.value = [...rows.value, { key: nextKey++, from: null, stop_id: id, arrival_offset: 0, departure_offset: 0, minutes, loadedMinutes: null }]
  candidate.value = null
}
function move(index: number, by: -1 | 1) {
  const list = [...rows.value]
  const [row] = list.splice(index, 1)
  list.splice(index + by, 0, row!)
  rows.value = list
}
function drop(index: number) {
  rows.value = rows.value.filter((_, i) => i !== index)
}
async function created(id: string) {
  forgetReferences(op.currentId.value, ['stops', 'stopsBare'])
  await loadAll()
  add(id)
}
function deleted() {
  open.value = false
  emit('deleted')
}
function opened() {
  map.value?.resize()
  map.value?.fitAll()
}

async function save() {
  if (!valid.value || !op.currentId.value) return
  busy.value = true
  saveProblem.value = null
  try {
    // The generated types do not know that p_pattern_id may be null (a new pattern).
    const args = {
      p_pattern_id: props.pattern?.id ?? null,
      p_route_id: props.routeId,
      p_name: name.value.trim(),
      p_stops: patternStopsPayload(edited.value),
      ...(props.pattern ? { p_loaded_updated_at: props.pattern.updated_at } : {}),
    } as SaveArgs
    const { data, error } = await supabase.rpc('save_pattern_stops', args)
    if (error) throw error
    notify.success(t('common.saved'))
    open.value = false
    emit('saved', data as string)
  }
  catch (err) {
    const why = patternSaveError(err)
    if (!why) {
      notify.error(err)
      return
    }
    if (why === 'changed' || why === 'gone' || why === 'routeGone') {
      // This list no longer matches the saved one: show the page as it is now.
      notify.info(t(`patterns.saveError.${why}`))
      open.value = false
      if (why !== 'changed') emit('deleted')
      else emit('saved', props.pattern!.id)
      return
    }
    // Nothing was saved: keep the dialog and the list for another try.
    saveProblem.value = why
    if (why === 'stopGone') {
      forgetReferences(op.currentId.value, ['stops', 'stopsBare'])
      await loadAll()
    }
  }
  finally {
    busy.value = false
  }
}
function archived() {
  open.value = false
  emit('archived')
}
</script>

<template>
  <v-dialog v-model="open" max-width="1100" scrollable @after-enter="opened">
    <v-card :title="pattern ? t('patterns.editStops') : t('patterns.new')" data-testid="pattern-dialog">
      <v-card-text class="pt-4">
        <v-alert v-if="loadError" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: loadError }) }}</v-alert>
        <v-row>
          <v-col cols="12" md="6">
            <v-text-field v-model="name" :label="t('patterns.name')" :hint="t('patterns.nameHint')" :maxlength="TEXT_MAX.name" :counter="TEXT_MAX.name" persistent-hint class="mb-2" data-testid="pattern-name" />
            <div class="text-subtitle-2 mt-2">{{ t('patterns.stopsInOrder') }}</div>
            <div class="text-caption text-medium-emphasis mb-2">{{ t('routes.offsetsHint') }}</div>
            <div v-if="rows.length === 0" class="text-body-2 text-medium-emphasis py-4">{{ t('patterns.noneYet') }}</div>
            <v-table v-else density="compact" data-testid="pattern-edit-stops">
              <tbody>
                <tr v-for="(r, i) in rows" :key="r.key">
                  <td class="tabular" style="width: 2em">{{ i + 1 }}</td>
                  <td>{{ stopName(r.stop_id) }}</td>
                  <td style="width: 9.5em">
                    <v-text-field
                      v-model="r.minutes"
                      type="number"
                      min="0"
                      step="1"
                      density="compact"
                      hide-details
                      :suffix="t('patterns.min')"
                      :aria-label="t('patterns.minutesFor', { name: stopName(r.stop_id) })"
                    />
                  </td>
                  <td class="text-no-wrap" style="width: 1%">
                    <v-btn icon="mdi-arrow-up" size="small" variant="text" :disabled="i === 0" :aria-label="t('patterns.up')" @click="move(i, -1)" />
                    <v-btn icon="mdi-arrow-down" size="small" variant="text" :disabled="i === rows.length - 1" :aria-label="t('patterns.down')" @click="move(i, 1)" />
                    <v-btn icon="mdi-close" size="small" variant="text" :aria-label="t('patterns.remove')" @click="drop(i)" />
                  </td>
                </tr>
              </tbody>
            </v-table>
            <v-alert v-if="rows.length > 0 && problems.length > 0" type="info" variant="tonal" density="compact" class="mt-3" data-testid="pattern-problems">
              <div v-for="p in problems" :key="p">{{ t(`patterns.problem.${p}`) }}</div>
            </v-alert>
            <v-alert v-if="pattern" type="info" variant="text" density="compact" class="mt-2 px-0 text-caption">
              {{ t('patterns.ridersHint') }}
            </v-alert>
          </v-col>
          <v-col cols="12" md="6">
            <div class="text-subtitle-2 mb-1">{{ t('patterns.addStop') }}</div>
            <div class="text-caption text-medium-emphasis mb-2">{{ t('patterns.addHint') }}</div>
            <StopMap ref="map" :stops="mapStops" :selected-id="candidate" :marked="onList" height="300px" @select="candidate = $event" @center="center = $event" />
            <div v-if="candidate" class="d-flex align-center ga-2 mt-2" data-testid="candidate">
              <span class="flex-grow-1">{{ stopName(candidate) }}</span>
              <v-btn color="primary" variant="tonal" prepend-icon="mdi-plus" @click="add(candidate)">{{ t('patterns.addThis') }}</v-btn>
            </div>
            <div class="text-caption text-medium-emphasis mt-3">{{ rows.length > 0 ? t('patterns.nearestToLast') : t('patterns.nearestToMap') }}</div>
            <v-list density="compact" data-testid="nearest-stops">
              <v-list-item v-for="s in nearest" :key="s.id" :title="text(s.name)" :subtitle="s.distance !== null ? formatDistance(s.distance) : t('routes.noLocation')" @click="add(s.id)">
                <template #append>
                  <v-icon icon="mdi-plus" />
                </template>
              </v-list-item>
            </v-list>
            <v-btn variant="text" prepend-icon="mdi-map-marker-plus" class="mt-1" data-testid="pattern-new-stop" @click="stopDialog = true">{{ t('patterns.newStop') }}</v-btn>
          </v-col>
        </v-row>
      </v-card-text>
      <!-- Outside the scrolling part: always in view next to the buttons. -->
      <v-alert v-if="saveProblem" type="warning" variant="tonal" class="mx-4 mt-2 flex-grow-0" closable data-testid="pattern-save-problem" @click:close="saveProblem = null">
        {{ t(`patterns.saveError.${saveProblem}`) }}
      </v-alert>
      <v-card-actions>
        <template v-if="pattern">
          <PatternDelete :pattern="pattern" :disabled="busy" @deleted="deleted" @archived="archived" />
          <PatternArchive v-if="!pattern.archived_at" :pattern="pattern" :disabled="busy" @archived="archived" />
        </template>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" data-testid="pattern-save" @click="save">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
    <StopDialog v-model="stopDialog" :stop="null" :stops="stops" :near="anchor" offer-existing @saved="created" @use="add" />
  </v-dialog>
</template>
