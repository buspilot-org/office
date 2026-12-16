<script setup lang="ts">
// Status (office#22): is every bus visible to riders today? So office staff
// see problems before parents call. Per vehicle: who is on shift, the last
// position, the trip the engine matches, whether riders can see it, and the
// crew's last system check (vehicle-app#18). Buspilot itself on top. The
// engine answers with status codes (GET /v1/staff/operators/:id/status,
// server#31); this page turns them into plain words. Owners and editors.
import type { Database } from '~/types/database.types'
import type { EngineStatus, OpenShiftRow, VehicleProblem, VehicleStatusRow } from '~/utils/systemStatus'
import { buildStatusRows, engineBaseUrl, minutesAgo, serviceProblems } from '~/utils/systemStatus'
import { FRESH_ENOUGH_MS, MIN_GAP_MS, SOON_MS } from '~/utils/staffStream'

definePageMeta({ roles: ['owner', 'editor'] })

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const config = useRuntimeConfig()
const op = useOperator()
const text = useText()
const staffNames = useStaffNames()
const reference = useReferenceData()

const REFRESH_MS = 30_000

const engineUrl = computed(() => engineBaseUrl(String(config.public.engineUrl ?? ''), String(config.public.positionsUrl ?? '')))
const vehicles = shallowRef<{ id: string, name: string, sign_in_required: boolean }[]>([])
const shifts = shallowRef<OpenShiftRow[]>([])
const engine = shallowRef<EngineStatus | null>(null)
const engineUnreachable = ref(false)
// The engine refused the session (expired): sign in again, not "no connection".
const engineSignedOut = ref(false)
let namesLoadedFor: string | null = null
// People on a shift the names were read fresh for (office#117): someone who
// has left stays unknown, and is not a reason to read the names again.
const namesTried = new Set<string>()
// Buses on a shift the vehicles were read fresh for: a bus added or turned
// back on in another tab shows at once, without reading on every poll.
const vehiclesTried = new Set<string>()
const checkedAt = ref<Date | null>(null)

class SignedOutError extends Error {}

async function fetchEngine(operatorId: string): Promise<EngineStatus | null> {
  if (!engineUrl.value) return null
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new SignedOutError()
  const res = await fetch(`${engineUrl.value}/v1/staff/operators/${encodeURIComponent(operatorId)}/status`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  })
  if (res.status === 401) throw new SignedOutError()
  if (!res.ok) throw new Error(`engine ${res.status}`)
  const body = await res.json() as EngineStatus
  // A newer answer format this page does not know: say it cannot check.
  if (body?.v !== 1) throw new Error('unknown answer format')
  return body
}

const { loading, error, reload, refresh } = useOperatorLoader(async (operatorId, isStale) => {
  const [veh, sh, eng] = await Promise.all([
    reference.vehicles(operatorId),
    supabase
      .from('shift')
      .select('id, vehicle_id, started_at, started_by, shift_crew(user_id, role, left_at), shift_check(checked_at, status, result)')
      .eq('operator_id', operatorId)
      .is('ended_at', null),
    fetchEngine(operatorId).then(
      e => ({ e, failed: false, signedOut: false }),
      (err: unknown) => ({ e: null, failed: true, signedOut: err instanceof SignedOutError }),
    ),
  ])
  if (isStale()) return
  if (sh.error) throw sh.error
  if (namesLoadedFor !== operatorId) vehiclesTried.clear()
  let list = veh
  const shiftBuses = (sh.data ?? []).map(x => x.vehicle_id).filter((id): id is string => !!id)
  const missing = shiftBuses.filter(id => !list.some(v => v.id === id && v.active) && !vehiclesTried.has(id))
  if (missing.length > 0) {
    forgetReferences(operatorId, ['vehicles'])
    list = await reference.vehicles(operatorId)
    if (isStale()) return
    for (const id of missing) vehiclesTried.add(id)
  }
  vehicles.value = list.filter(v => v.active)
  shifts.value = sh.data as unknown as OpenShiftRow[]
  engine.value = eng.e
  engineUnreachable.value = eng.failed
  engineSignedOut.value = eng.signedOut
  checkedAt.value = new Date()
  // Names once per operator (another page may have read them). Someone on
  // a shift still unknown: read them fresh, since the person may have just
  // joined; once that read worked, the same people never read them again.
  const ids = shifts.value.flatMap(x => x.shift_crew.map(c => c.user_id))
  if (namesLoadedFor !== operatorId) {
    namesTried.clear()
    namesLoadedFor = operatorId
    await staffNames.load(operatorId, isStale)
    if (isStale()) return
  }
  if (ids.some(id => !staffNames.names.value.has(id) && !namesTried.has(id))) {
    if (await staffNames.load(operatorId, isStale, { fresh: true })) for (const id of ids) namesTried.add(id)
  }
})

// Every 30 s, as before: a bus that falls silent or a trip that becomes due
// moves no counter. The engine's staff stream (server#286) makes reads come
// sooner when shifts or trips change.
let timer: ReturnType<typeof setInterval> | null = null
let soon: ReturnType<typeof setTimeout> | undefined
let soonAt = 0
let lastReadAt = 0
// A read that starts or ends counts (the first one too).
watch(loading, () => {
  lastReadAt = Date.now()
})
function read() {
  if (loading.value || document.visibilityState !== 'visible') return
  lastReadAt = Date.now()
  void refresh()
}
function readIn(ms: number) {
  const at = Date.now() + ms
  if (soon !== undefined && soonAt <= at) return
  clearTimeout(soon)
  soonAt = at
  soon = setTimeout(() => {
    soon = undefined
    // A change waits for a running read; a hidden tab reads when it comes back.
    if (loading.value && document.visibilityState === 'visible') return readIn(SOON_MS)
    read()
  }, ms)
}
useStaffStream((parts, fresh) => {
  // (Re)connected: changes may have been missed, unless just read.
  if (fresh) return Date.now() - lastReadAt < FRESH_ENOUGH_MS ? undefined : readIn(0)
  // Positions are read by the 30 s timer.
  if (parts.includes('trips') || parts.includes('shifts')) readIn(Math.max(SOON_MS, MIN_GAP_MS - (Date.now() - lastReadAt)))
})
function startTimer() {
  if (timer) clearInterval(timer)
  timer = setInterval(read, REFRESH_MS)
}
// Back on the tab: fresh at once instead of up to 30 s old.
function onVisible() {
  if (document.visibilityState === 'visible') read()
}
onMounted(() => {
  startTimer()
  document.addEventListener('visibilitychange', onVisible)
})
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  clearTimeout(soon)
  document.removeEventListener('visibilitychange', onVisible)
})

const configured = computed(() => !!engineUrl.value)
const problems = computed(() => (configured.value ? serviceProblems(engine.value?.service ?? null, engineUnreachable.value || !engine.value, engineSignedOut.value) : []))
const rows = computed(() => buildStatusRows(vehicles.value, shifts.value, configured.value && !engineUnreachable.value ? engine.value : null))
const busesWithProblems = computed(() => rows.value.filter(r => r.problems.length > 0).length)

const clock = (iso: string) => formatClock(iso, op.timezone.value)

function crewLine(r: VehicleStatusRow): string {
  if (!r.shift) return t('status.noShift')
  const names = [r.shift.driverId, ...r.shift.assistantIds].map(id => staffNames.label(id)).join('・')
  return t('status.onShift', { names, time: clock(r.shift.since) })
}

function positionLine(r: VehicleStatusRow): string {
  if (!r.position) return t('status.position.unknown')
  if (r.position.status === 'none') return t('status.position.none')
  const m = minutesAgo(r.position.ageS) ?? 0
  return m < 1 ? t('status.position.justNow') : t('status.position.ago', { n: m })
}

function tripName(r: VehicleStatusRow): string {
  const trip = r.trip
  if (!trip) return ''
  if (trip.kind === 'live') return text(trip.title) || t('today.liveTrip')
  return trip.routeShortName || text(trip.routeName) || t('status.trip.unnamed')
}

function tripLine(r: VehicleStatusRow): string {
  const trip = r.trip
  if (!trip) return t('status.trip.unknown')
  if (trip.status === 'none') return t(`status.trip.none.${trip.reason ?? 'no_trip_today'}`)
  // A running trip: when it actually left; otherwise its planned start.
  const at = trip.status === 'running' ? trip.startedAt ?? trip.startsAt : trip.startsAt
  const key = `status.trip.${trip.status}${trip.forVehicle === 'any' ? 'Any' : ''}${at ? '' : 'NoTime'}`
  return t(key, { name: tripName(r), time: at ? clock(at) : '' })
}

function ridersLine(r: VehicleStatusRow): string {
  if (r.riders === 'yes') return t('status.riders.yes')
  if (r.riders === 'no') return t('status.riders.no')
  if (r.riders === 'no_trip') return t('status.riders.noTrip')
  return t('status.riders.unknown')
}

function checkLine(r: VehicleStatusRow): string {
  if (!r.shift) return ''
  const c = r.check
  if (!c) return t('status.check.none')
  if (c.status === 'ok') return t('status.check.ok', { time: clock(c.at) })
  return t('status.check.warn', { time: clock(c.at), what: c.first ? t(`status.checkItem.${c.first}`) : '' }, c.warnings.length)
}

const problemText = (p: VehicleProblem) => t(`status.problem.${p}`)
const ridersTone = (r: VehicleStatusRow) => (r.riders === 'yes' ? 'on-time' : r.riders === 'no' ? 'delayed' : 'unknown')
</script>

<template>
  <div>
    <PageHeader :title="t('status.title')" :subtitle="t('status.subtitle')">
      <v-btn variant="tonal" prepend-icon="mdi-refresh" :loading="loading" data-testid="status-refresh" @click="reload">{{ t('status.refresh') }}</v-btn>
    </PageHeader>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>

    <!-- Buspilot itself -->
    <v-alert v-if="!configured" type="info" variant="tonal" class="mb-4" data-testid="status-not-configured">{{ t('status.notConfigured') }}</v-alert>
    <v-alert v-else-if="checkedAt && problems.length === 0" type="success" variant="tonal" class="mb-4" role="status" data-testid="status-service-ok">
      {{ t('status.service.ok') }}
    </v-alert>
    <v-alert v-else-if="checkedAt" type="warning" variant="tonal" class="mb-4" role="status" data-testid="status-service-warn">
      <div v-for="p in problems" :key="p">{{ t(`status.service.${p}`) }}</div>
    </v-alert>

    <div v-if="checkedAt" class="text-body-2 text-medium-emphasis mb-3" aria-live="polite" data-testid="status-summary">
      <div>{{ busesWithProblems === 0 ? t('status.allGood') : t('status.someProblems', { n: busesWithProblems }, busesWithProblems) }}</div>
      <div>{{ t('status.updated', { time: clock(checkedAt.toISOString()) }) }}</div>
    </div>

    <EmptyState v-if="checkedAt && rows.length === 0" icon="mdi-bus" :title="t('status.noVehicles')" />

    <v-card
      v-for="r in rows"
      :key="r.vehicleId"
      border
      flat
      class="mb-3"
      data-testid="status-vehicle"
      :data-vehicle-id="r.vehicleId"
    >
      <v-card-item>
        <div class="d-flex flex-wrap align-center ga-2">
          <span class="text-h6">{{ r.name }}</span>
          <StatusChip :tone="ridersTone(r)" data-testid="status-riders">{{ ridersLine(r) }}</StatusChip>
        </div>
      </v-card-item>
      <v-card-text class="pt-0">
        <v-alert
          v-for="p in r.problems"
          :key="p"
          type="warning"
          variant="tonal"
          density="compact"
          class="mb-2"
          data-testid="status-problem"
          :data-problem="p"
        >
          {{ problemText(p) }}
        </v-alert>
        <div class="status-lines">
          <div><v-icon size="small" icon="mdi-account-tie" class="mr-1" />{{ crewLine(r) }}</div>
          <div data-testid="status-position"><v-icon size="small" icon="mdi-map-marker-radius-outline" class="mr-1" />{{ positionLine(r) }}</div>
          <div data-testid="status-trip"><v-icon size="small" icon="mdi-bus-clock" class="mr-1" />{{ tripLine(r) }}</div>
          <div v-if="r.shift" data-testid="status-check"><v-icon size="small" icon="mdi-clipboard-check-outline" class="mr-1" />{{ checkLine(r) }}</div>
        </div>
      </v-card-text>
    </v-card>
  </div>
</template>

<style scoped>
.status-lines {
  display: grid;
  gap: 4px;
  font-size: 0.9375rem;
}
</style>
