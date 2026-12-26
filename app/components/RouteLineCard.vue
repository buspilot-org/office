<script setup lang="ts">
// The lines of a route's patterns (office#219), above the stops and the map:
// - every drive of the route that waits for someone to check its line;
// - for the pattern on screen: that the bus is not shown yet, its drives that
//   are planned or running, and the button to plan one.
// Drives start and end elsewhere (Buspilot Crew, the engine), so it reads
// again when the engine's staff stream says that trips changed.
import type { Database } from '~/types/database.types'
import type { RecordingRow } from '~/utils/routeRecording'
import type { VehicleData } from '~/utils/tracker'
import { FRESH_ENOUGH_MS, readDelay } from '~/utils/staffStream'

interface LinePattern { id: string, name: string, shape_id: string | null, archived_at: string | null, valid_from?: string | null, valid_until?: string | null }
const props = defineProps<{
  routeId: string
  patterns: readonly LinePattern[]
  /** The pattern on screen. */
  pattern: LinePattern | null
  color?: string | null
  /** A drive to open for checking (a link from Today). */
  check?: string | null
}>()
/** changed: a pattern has another line now. */
const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()
const reference = useReferenceData()
const router = useRouter()
const currentRoute = useRoute()

const rows = shallowRef<RecordingRow[]>([])
const vehicles = shallowRef<readonly VehicleData[]>([])
const today = ref('')
/** False until a first read worked: "no drive" is not known before. */
const loaded = ref(false)
let shownFor = ''
let lastReadAt = 0
let linked = props.check ?? null
let left = false

const { error, refresh } = useOperatorLoader(async (operatorId, isStale) => {
  lastReadAt = Date.now()
  const [rec, veh] = await Promise.all([
    supabase.from('route_recording').select(RECORDING_SELECT)
      .eq('operator_id', operatorId)
      .eq('pattern.route_id', props.routeId)
      .in('status', ['recording', 'review'])
      .order('created_at', { ascending: false }),
    reference.vehicles(operatorId),
  ])
  // Left the page meanwhile: its address is another page's now.
  if (isStale() || left) return
  if (rec.error) throw rec.error
  const before = shownFor === `${operatorId} ${props.routeId}` ? rows.value : []
  shownFor = `${operatorId} ${props.routeId}`
  rows.value = rec.data as unknown as RecordingRow[]
  vehicles.value = veh
  today.value = dateInTimeZone(new Date(), op.timezone.value)
  loaded.value = true
  // A drive that someone else decided on: its pattern may have a line now.
  if (before.some(r => !rows.value.some(now => now.id === r.id))) emit('changed')
  if (linked) {
    const row = rows.value.find(r => r.id === linked && r.status === 'review')
    linked = null
    if (!row) notify.info(t('routeLine.error.decided'))
    else if (row.pattern?.archived_at) notify.info(t('routeLine.error.archived'))
    else openReview(row)
    // Once: loading the page again must not ask for it when it is decided.
    const { check: _, ...query } = currentRoute.query
    void router.replace({ query })
  }
})
watch(() => props.routeId, () => void refresh())

/** No new drive for one that is over (office#234); a planned one can still be called off. */
const plannable = computed(() => !!props.pattern && inUse(props.pattern, today.value))
const usable = computed(() => props.patterns.filter(p => inUse(p, today.value)))
// A drive of a pattern that is not in use cannot be decided on.
const reviews = computed(() => rows.value.filter(r => r.status === 'review' && !r.pattern?.archived_at))
const drives = computed(() => rows.value.filter(r => r.status === 'recording' && r.pattern_id === props.pattern?.id))
const hasReview = computed(() => reviews.value.some(r => r.pattern_id === props.pattern?.id))

const vehicleName = (id: string | null | undefined) => vehicles.value.find(v => v.id === id)?.name ?? '—'
const driveLabel = (r: RecordingRow) => t('routeLine.drive', { bus: vehicleName(r.trip?.vehicle_id), day: r.trip?.service_date ?? '—' })
const patternName = (r: RecordingRow) => r.pattern?.name ?? ''

// Changes from elsewhere. Only while something here can change: a drive that
// is not decided, or a pattern that may be driven for its line.
const relevant = () => rows.value.length > 0 || usable.value.some(p => !p.shape_id)
let soon: ReturnType<typeof setTimeout> | undefined
function readIn(ms: number) {
  if (soon !== undefined) return
  soon = setTimeout(() => {
    soon = undefined
    void refresh()
  }, ms)
}
const stream = useStaffStream((parts, fresh) => {
  if (fresh) {
    if (Date.now() - lastReadAt >= FRESH_ENOUGH_MS) readIn(0)
    return
  }
  if (!parts.includes('trips') || !relevant()) return
  const ms = readDelay(['trips'], ['trips'], Date.now() - lastReadAt, 0)
  if (ms !== null) readIn(ms)
})
// Without the stream there is no timer: read when the person comes back to the tab.
function onVisibility() {
  if (document.visibilityState === 'visible' && !stream.live.value && isOnline() && relevant()) readIn(0)
}
onMounted(() => document.addEventListener('visibilitychange', onVisibility))
onBeforeUnmount(() => {
  left = true
  clearTimeout(soon)
  document.removeEventListener('visibilitychange', onVisibility)
})

const planOpen = ref(false)

const reviewOpen = ref(false)
const reviewing = shallowRef<RecordingRow | null>(null)
const reviewPattern = computed(() => props.patterns.find(p => p.id === reviewing.value?.pattern_id) ?? null)
function openReview(r: RecordingRow) {
  reviewing.value = r
  reviewOpen.value = true
}
/** Gone by our own doing: not someone else's decision when the next read lacks it. */
function forget(id: string | undefined) {
  rows.value = rows.value.filter(r => r.id !== id)
}
function decided() {
  forget(reviewing.value?.id)
  void refresh()
  emit('changed')
}

// End a running drive, or call off a planned one. A planned one only while it
// has not started: the bus may have left while the question was open (#232).
const endTrip = useEndTrip()
const ending = shallowRef<RecordingRow | null>(null)
const endOpen = computed({ get: () => !!ending.value, set: (v) => { if (!v) ending.value = null } })
const endsRunning = computed(() => ending.value?.trip?.status === 'active')
const busy = ref(false)
async function endDrive() {
  const id = ending.value?.trip?.id
  if (!id || busy.value) return
  busy.value = true
  const running = endsRunning.value
  const { outcome, error: err } = await endTrip(id, !running)
  busy.value = false
  if (err) return notify.error(err)
  if (outcome === 'cancelled') forget(ending.value?.id)
  ending.value = null
  if (outcome === 'cancelled') notify.success(t('routeLine.calledOff'))
  else if (outcome === 'ended') notify.success(t('routeLine.ended'))
  else if (outcome === 'changed') notify.info(t('routeLine.driveChanged'))
  // Cancelled is also a drive that ended on the way.
  else notify.info(t(outcome === 'alreadyCancelled' && !running ? 'routeLine.alreadyCalledOff' : 'routeLine.alreadyEnded'))
  await refresh()
}
</script>

<template>
  <div>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4" data-testid="route-line-failed">{{ t('common.loadFailed', { message: error }) }}</v-alert>

    <v-alert v-for="r in reviews" :key="r.id" type="info" variant="tonal" icon="mdi-map-check-outline" class="mb-4" data-testid="line-review">
      <div class="d-flex flex-wrap align-center ga-2">
        <div class="flex-grow-1" style="min-width: 14rem; flex-basis: 0">
          {{ t('routeLine.ready', { name: patternName(r) }) }}
          <div class="text-caption">{{ driveLabel(r) }}</div>
        </div>
        <v-btn color="primary" variant="flat" data-testid="line-check" @click="openReview(r)">{{ t('routeLine.check') }}</v-btn>
      </div>
    </v-alert>

    <template v-if="loaded && pattern && !pattern.archived_at">
      <v-alert v-if="plannable && !pattern.shape_id && !hasReview" type="info" variant="tonal" icon="mdi-map-marker-path" class="mb-4" data-testid="line-missing">
        <div class="d-flex flex-wrap align-center ga-2">
          <span class="flex-grow-1" style="min-width: 14rem; flex-basis: 0">{{ t('routeLine.missing') }}</span>
          <v-btn v-if="drives.length === 0" color="primary" variant="flat" data-testid="line-plan" @click="planOpen = true">{{ t('routeLine.plan') }}</v-btn>
        </div>
      </v-alert>

      <v-card v-for="r in drives" :key="r.id" border flat class="mb-4" data-testid="line-drive">
        <v-card-text class="d-flex flex-wrap align-center ga-3 py-2">
          <v-icon icon="mdi-bus-marker" size="small" class="text-medium-emphasis" />
          <div class="flex-grow-1 text-body-2" style="min-width: 12rem; flex-basis: 0">
            <div>
              <span class="font-weight-bold">{{ driveLabel(r) }}</span>
              <StatusChip class="ms-2" :tone="driveState(r, today) === 'missed' ? 'unknown' : 'primary'">{{ t(`routeLine.state.${driveState(r, today)}`) }}</StatusChip>
            </div>
            <div class="text-caption text-medium-emphasis">{{ t(`routeLine.stateHint.${driveState(r, today)}`) }}</div>
          </div>
          <v-btn size="small" variant="tonal" data-testid="line-drive-end" @click="ending = r">{{ t(r.trip?.status === 'active' ? 'routeLine.end' : 'routeLine.callOff') }}</v-btn>
        </v-card-text>
      </v-card>

      <div v-if="plannable && (pattern.shape_id || hasReview || drives.length > 0)" class="mb-4">
        <v-btn size="small" variant="text" prepend-icon="mdi-map-marker-path" data-testid="line-plan-again" @click="planOpen = true">{{ t(pattern.shape_id ? 'routeLine.recordAgain' : 'routeLine.planAnother') }}</v-btn>
      </div>
      <RecordingPlanDialog v-model="planOpen" :pattern="pattern" :vehicles="vehicles" @planned="refresh" />
    </template>

    <RecordingReviewDialog
      v-model="reviewOpen"
      :recording-id="reviewing?.id ?? null"
      :drive="reviewing ? driveLabel(reviewing) : ''"
      :pattern="reviewPattern"
      :patterns="patterns"
      :color="color"
      @decided="decided"
    />
    <ConfirmDialog
      v-model="endOpen"
      :title="t(endsRunning ? 'routeLine.endTitle' : 'routeLine.callOffTitle')"
      :text="t(endsRunning ? 'routeLine.endText' : 'routeLine.callOffText')"
      :confirm-label="t(endsRunning ? 'routeLine.end' : 'routeLine.callOff')"
      confirm-color="primary"
      :busy="busy"
      @confirm="endDrive"
    />
  </div>
</template>
