<script setup lang="ts">
// Check the line of a recorded drive (office#219): the line on the map with
// the stops in order, how far each stop is from it, and what is wrong with
// it. The server works the line out each time it is asked, so "Use this
// line" names the version that was shown; when it changed meanwhile, the new
// one is shown and nothing is saved.
import { useDisplay } from 'vuetify'
import type { Database } from '~/types/database.types'
import type { MapStop } from '~/components/RouteMap.vue'
import type { DecisionError, ProposedLine, StopFit } from '~/utils/routeRecording'

const props = defineProps<{
  recordingId: string | null
  /** Bus and day of the drive. */
  drive: string
  pattern: { id: string, name: string, shape_id: string | null } | null
  /** The route's patterns, to name the others that get the line. */
  patterns: readonly { id: string, name: string }[]
  color?: string | null
}>()
const open = defineModel<boolean>({ required: true })
/** decided: this drive needs no decision any more (by us or someone else). */
const emit = defineEmits<{ decided: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const text = useText()
const notify = useNotify()
const { xs } = useDisplay()

const proposed = shallowRef<ProposedLine | null>(null)
const names = shallowRef(new Map<string, string>())
const places = shallowRef(new Map<string, LngLat>())
const loading = ref(false)
const loadError = ref<string | null>(null)
const problem = ref<DecisionError | null>(null)
const busy = ref<'use' | 'discard' | null>(null)
const confirmDiscard = ref(false)

let run = 0
async function load() {
  const id = props.recordingId
  if (!id) return
  const mine = ++run
  loading.value = true
  loadError.value = null
  try {
    const { data, error } = await supabase.rpc('route_recording_line', { p_id: id })
    if (error) throw error
    const line = parseProposedLine(data)
    if (!line) throw new Error('route_recording_line')
    // The stops as they are now: one may have moved since the page loaded.
    const ids = [...new Set(line.stops.map(s => s.stopId))]
    const [stops, locations] = await Promise.all([
      supabase.from('stop').select('id, name').in('id', ids),
      supabase.from('stop_location').select('id, location').in('id', ids),
    ])
    if (stops.error) throw stops.error
    if (locations.error) throw locations.error
    if (mine !== run) return
    names.value = new Map(stops.data.map(s => [s.id, text(s.name)]))
    places.value = new Map(locations.data.flatMap((l) => {
      const g = tryParseWkb(l.location)
      return l.id && g?.type === 'Point' ? [[l.id, g.coordinates] as const] : []
    }))
    proposed.value = line
  }
  catch (err) {
    if (mine !== run) return
    proposed.value = null
    const why = decisionError(err)
    if (why === 'decided') return over()
    loadError.value = why ? t(`routeLine.error.${why}`) : t('common.loadFailed', { message: String((err as { message?: unknown } | null)?.message ?? err) })
  }
  finally {
    if (mine === run) loading.value = false
  }
}

watch([open, () => props.recordingId], ([isOpen]) => {
  run++
  if (!isOpen) return
  proposed.value = null
  problem.value = null
  confirmDiscard.value = false
  void load()
}, { immediate: true })

/** Someone else has decided. */
function over() {
  notify.info(t('routeLine.error.decided'))
  close()
}
function close() {
  open.value = false
  emit('decided')
}

const stops = computed(() => (proposed.value?.stops ?? []).map(s => ({
  ...s,
  name: names.value.get(s.stopId) ?? '—',
  fit: stopFit(s, !!proposed.value?.line),
})))
// To the metre: 65 m here is the difference between a good line and one that is too short.
const metres = (m: number) => `${Math.round(m)} m`
const far = computed(() => stops.value.filter(s => s.fit === 'far'))
const missed = computed(() => stops.value.filter(s => s.fit === 'missed'))
const farText = computed(() => far.value.map(s => t('routeLine.farStop', { name: s.name, distance: metres(s.offM!) })).join(t('routeLine.listSeparator')))
const others = computed(() => {
  const ids = new Set(proposed.value?.patternIds)
  return props.patterns.filter(p => ids.has(p.id) && p.id !== props.pattern?.id).map(p => p.name)
})
const problemKey = computed(() => {
  const p = proposed.value?.problem
  return !p ? null : p === 'stops_missed' || p === 'no_track' ? p : 'other'
})

// The map says it too, in the stop's label. A stop served twice has one
// marker, which takes the worse of its visits.
const worse: Record<StopFit, number> = { unknown: 0, near: 0, far: 1, missed: 2 }
const mapStops = computed<MapStop[]>(() => {
  const worst = new Map<string, (typeof stops.value)[number]>()
  for (const s of stops.value) {
    const w = worst.get(s.stopId)
    if (!w || worse[s.fit] > worse[w.fit] || (s.fit === 'far' && w.fit === 'far' && s.offM! > w.offM!)) worst.set(s.stopId, s)
  }
  return stops.value.map((s) => {
    const w = worst.get(s.stopId)!
    const mark = w.fit === 'missed' ? t('routeLine.missed') : w.fit === 'far' ? metres(w.offM!) : null
    return { sequence: s.sequence, name: mark ? t('routeLine.markedStop', { name: s.name, mark }) : s.name, coordinates: places.value.get(s.stopId) ?? null, stopId: s.stopId }
  })
})

async function decide(what: 'use' | 'discard') {
  if (!props.recordingId || busy.value || (what === 'use' && !proposed.value)) return
  busy.value = what
  problem.value = null
  try {
    const { error } = what === 'use'
      ? await supabase.rpc('accept_route_recording', { p_id: props.recordingId, p_version: proposed.value!.version })
      : await supabase.rpc('discard_route_recording', { p_id: props.recordingId })
    if (error) throw error
    notify.success(t(what === 'use' ? 'routeLine.used' : 'routeLine.discarded'))
    close()
  }
  catch (err) {
    const why = decisionError(err)
    if (why === 'decided') return over()
    if (!why) return notify.error(err)
    if (why === 'changed') {
      await load()
      // The new line did not load: that error shows instead.
      if (!proposed.value) return
    }
    problem.value = why
  }
  finally {
    busy.value = null
    confirmDiscard.value = false
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="1000" scrollable :fullscreen="xs" :persistent="!!busy">
    <v-card data-testid="recording-review">
      <v-card-title class="text-wrap">{{ t('routeLine.reviewTitle', { name: pattern?.name ?? '' }) }}</v-card-title>
      <v-card-subtitle class="text-wrap">{{ drive }}</v-card-subtitle>
      <v-card-text>
        <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-3" />
        <v-alert v-if="loadError" type="error" variant="tonal" density="compact" class="mb-3" data-testid="recording-load-error">{{ loadError }}</v-alert>
        <template v-if="proposed">
          <v-alert v-if="problemKey" type="warning" variant="tonal" density="compact" class="mb-3" data-testid="recording-problem">{{ t(`routeLine.problem.${problemKey}`) }}</v-alert>
          <p v-else class="mb-3">{{ t('routeLine.reviewText') }}</p>
          <v-alert v-if="far.length > 0" type="warning" variant="tonal" density="compact" class="mb-3" data-testid="recording-far">
            <div class="font-weight-bold">{{ t('routeLine.far', { stops: farText }) }}</div>
            {{ t('routeLine.farHint') }}
          </v-alert>
          <v-row>
            <v-col cols="12" md="7">
              <ClientOnly>
                <RouteMap :line="proposed.line" :stops="mapStops" :color="color" :height="xs ? '300px' : '420px'" :side-room="104" />
              </ClientOnly>
              <div v-if="proposed.line && proposed.lengthM !== null" class="text-caption text-medium-emphasis mt-1">{{ t('routeLine.length', { distance: formatDistance(proposed.lengthM) }) }}</div>
            </v-col>
            <v-col cols="12" md="5">
              <v-table density="compact" class="border rounded" data-testid="recording-stops">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{{ t('routes.stop') }}</th>
                    <th v-if="proposed.line" class="text-right">{{ t('routeLine.distance') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="s in stops" :key="s.sequence" :data-fit="s.fit">
                    <td class="tabular">{{ s.sequence }}</td>
                    <td>
                      <NuxtLink v-if="s.fit === 'missed' || s.fit === 'far'" :to="`/stops?stop=${s.stopId}`">{{ s.name }}</NuxtLink>
                      <template v-else>{{ s.name }}</template>
                    </td>
                    <td v-if="proposed.line" class="text-right tabular text-no-wrap">
                      <StatusChip v-if="s.fit === 'missed'" tone="error">{{ t('routeLine.missed') }}</StatusChip>
                      <StatusChip v-else-if="s.fit === 'far'" tone="delayed">{{ metres(s.offM!) }}</StatusChip>
                      <template v-else>{{ s.offM === null ? '—' : metres(s.offM) }}</template>
                    </td>
                  </tr>
                </tbody>
              </v-table>
              <p v-if="missed.length > 0 || far.length > 0" class="text-caption text-medium-emphasis mt-1">{{ t('routeLine.stopLinkHint') }}</p>
            </v-col>
          </v-row>
          <template v-if="!problemKey">
            <p v-if="others.length > 0" class="mt-3 mb-0" data-testid="recording-others">{{ t('routeLine.others', { names: others.join(t('routeLine.listSeparator')) }) }}</p>
            <p v-if="pattern?.shape_id" class="mt-3 mb-0" data-testid="recording-replaces">{{ t('routeLine.replaces') }}</p>
          </template>
        </template>
      </v-card-text>
      <!-- Outside the scrolling part: always in view next to the buttons. -->
      <v-alert v-if="problem" type="warning" variant="tonal" density="compact" class="mx-4 mt-2 flex-grow-0" data-testid="recording-decision-problem">{{ t(`routeLine.error.${problem}`) }}</v-alert>
      <v-card-actions class="flex-wrap">
        <v-btn variant="text" :disabled="!proposed || loading || !!busy" data-testid="recording-discard" @click="confirmDiscard = true">{{ t('routeLine.discard') }}</v-btn>
        <v-spacer />
        <!-- Not while it saves: the answer shows here. -->
        <v-btn variant="text" :disabled="!!busy" @click="open = false">{{ t('common.close') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy === 'use'" :disabled="!proposed || !!proposed.problem || loading || !!busy" data-testid="recording-use" @click="decide('use')">{{ t('routeLine.use') }}</v-btn>
      </v-card-actions>
    </v-card>
    <ConfirmDialog
      v-model="confirmDiscard"
      :title="t('routeLine.discardTitle')"
      :text="t('routeLine.discardText')"
      :confirm-label="t('routeLine.discard')"
      confirm-color="primary"
      :busy="busy === 'discard'"
      @confirm="decide('discard')"
    />
  </v-dialog>
</template>
