<script setup lang="ts">
// Vehicles with their current state and drivers. The tracker ID
// (vehicle_trackers(), server#52) decides whose bus a tracker's positions belong
// to, so only the Buspilot team sets it (column privilege in the schema);
// editors see it read-only, and only for vehicles with an installed tracker
// (no sign-in, or an ID already set). The screen never says "Traccar".
// A phone that stays in a bus gets its ID from Office instead (BusPhoneDialog,
// server#50): the table shows "bus phone" for such vehicles. The ID is the
// credential for the bus's location: only the QR code carries it.
// "Sign-in required" (server#29): positions only from the phone of an open
// shift. Only owners switch it (trigger in the schema); editors see it.
// Bus count and pauses (office#88, server#168): the number of buses the
// operator declares decides the plan's price step; owners set it and pause
// vehicles, editors see both. "Usage" is a live preview of which vehicles
// count in a month; nothing is billed from this screen.
// Bus screens (office#131, server#269): a screen that stays in a bus signs in
// as that bus with a driver row of its own; it is never listed as a driver.
import type { Database } from '~/types/database.types'
import type { BusScreen } from '~/utils/busScreen'
import type { PlanUsage } from '~/utils/plan'
import type { VehicleData, VehicleTracker } from '~/utils/tracker'
import type { MonthUsage, VehiclePause } from '~/utils/vehiclePause'

definePageMeta({ roles: ['owner', 'editor'] })

type T = Database['public']['Tables']
type StateRow = T['vehicle_state']['Row']

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const config = useRuntimeConfig()
const op = useOperator()
const notify = useNotify()

const vehicles = shallowRef<VehicleData[]>([])
const trackers = shallowRef<VehicleTracker[]>([])
const trackerOf = (v: VehicleData | null) => trackers.value.find(x => x.vehicle_id === v?.id) ?? null
const states = shallowRef<StateRow[]>([])
const activeTrips = shallowRef<{ id: string, status: string }[]>([])
const drivers = shallowRef<string[]>([])
// The tracker column only when at least one vehicle has a tracker.
const showTrackers = computed(() => vehicles.value.some(v => hasTracker(v, trackerOf(v))))
const assignments = shallowRef<{ user_id: string, vehicle_id: string }[]>([])
const screens = shallowRef<BusScreen[]>([])
const now = ref(new Date())
const staffNames = useStaffNames()
const user = useSupabaseUser()
const pauses = shallowRef<VehiclePause[]>([])
const declaredBuses = ref<number | null>(null)
// The operator the bus count was loaded for: the card waits for it, so it
// never shows "not set" before loading or another operator's number.
const busCountFor = ref<string | null>(null)
// The plan's limits (office#90); null when not loaded (best effort).
const planUsage = shallowRef<PlanUsage | null>(null)
const vehiclesFull = computed(() => vehicleLimitReached(planUsage.value))
// This month's usage, for the paused-vehicle notices (office#94); best effort.
// The usage card shows the same rows for this month (office#100).
const monthUsage = shallowRef<MonthUsage[]>([])
const monthUsageError = ref('')
const usageMonth = ref('')
const today = computed(() => dateInTimeZone(now.value, op.timezone.value))

const reference = useReferenceData()
const { loading, error, reload } = useOperatorLoader(async (operatorId, isStale) => {
  now.value = new Date()
  const todayThere = dateInTimeZone(now.value, op.timezone.value)
  const [v, tr, s, d, dv, bs, pa, bc, pu, mu] = await Promise.all([
    reference.vehicles(operatorId),
    supabase.rpc('vehicle_trackers', { p_operator_id: operatorId }),
    supabase.from('vehicle_state').select('*').eq('operator_id', operatorId),
    supabase.from('staff_role').select('user_id').eq('operator_id', operatorId).eq('role', 'driver').order('created_at'),
    supabase.from('driver_vehicle').select('user_id, vehicle_id').eq('operator_id', operatorId),
    supabase.from('bus_screen').select('user_id, vehicle_id, created_at').eq('operator_id', operatorId),
    // Pauses that are not over yet (finished ones are history).
    supabase.from('vehicle_pause').select(PAUSE_COLUMNS).eq('operator_id', operatorId)
      .or(`paused_until.is.null,paused_until.gte.${todayThere}`),
    supabase.from('operator_bus_count').select('declared_buses').eq('operator_id', operatorId).maybeSingle(),
    // Best effort: without it, the page shows no plan notice.
    supabase.rpc('operator_plan_usage', { p_operator_id: operatorId }),
    // Best effort: without it, the page shows no paused-vehicle notice.
    supabase.rpc('vehicle_month_usage', { p_operator_id: operatorId, p_month: todayThere }),
    // Best effort: without names, drivers show as id labels.
    staffNames.load(operatorId, isStale, { pastStaff: false }),
  ])
  if (isStale()) return
  for (const res of [tr, s, d, dv, bs, pa, bc]) if (res.error) throw res.error
  vehicles.value = [...v]
  trackers.value = tr.data ?? []
  states.value = s.data ?? []
  screens.value = bs.data ?? []
  const screenUsers = busScreenUsers(screens.value)
  drivers.value = (d.data ?? []).map(x => x.user_id).filter(id => !screenUsers.has(id))
  assignments.value = (dv.data ?? []).filter(a => !screenUsers.has(a.user_id))
  pauses.value = pa.data ?? []
  declaredBuses.value = bc.data?.declared_buses ?? null
  busCountFor.value = operatorId
  planUsage.value = pu.error ? null : parsePlanUsage(pu.data)
  monthUsage.value = mu.error ? [] : (mu.data ?? []) as MonthUsage[]
  monthUsageError.value = mu.error?.message ?? ''
  usageMonth.value = todayThere
  const tripIds = states.value.map(x => x.trip_instance_id).filter((id): id is string => !!id)
  if (tripIds.length > 0) {
    const ti = await supabase.from('trip_instance').select('id, status').in('id', tripIds)
    if (isStale()) return
    if (ti.error) throw ti.error
    activeTrips.value = ti.data
  }
  else {
    activeTrips.value = []
  }
})

function stateOf(v: VehicleData) {
  const s = states.value.find(x => x.vehicle_id === v.id)
  if (!s) return { label: t('vehicles.state.noData'), tone: 'unknown' as const, detail: '' }
  const age = (now.value.getTime() - new Date(s.recorded_at).getTime()) / 1000
  const trip = activeTrips.value.find(x => x.id === s.trip_instance_id)
  const detail = t('vehicles.lastPosition', { time: formatClock(s.recorded_at, op.timezone.value), date: dateInTimeZone(new Date(s.recorded_at), op.timezone.value) })
  if (trip?.status === 'active') {
    return age > Number(config.public.stalePositionSeconds)
      // No recent position: the brand's "unknown" grey, not the delayed orange.
      ? { label: t('vehicles.state.stale'), tone: 'unknown' as const, detail }
      : { label: t('vehicles.state.onTrip'), tone: 'primary' as const, detail }
  }
  return { label: t('vehicles.state.idle'), tone: 'unknown' as const, detail }
}

// Drivers
const driversOf = (v: VehicleData) => assignments.value.filter(a => a.vehicle_id === v.id).map(a => a.user_id)
// Names from list_staff; drivers without a name are "Driver 1a2b3c4d".
const driverLabel = (userId: string) => personLabel(userId, staffNames.names.value, user.value?.sub ?? null, {
  you: t('drivers.you'),
  driver: t('drivers.driver'),
  unknown: t('drivers.unknown'),
})
const driverDialog = ref(false)
const driverVehicle = ref<VehicleData | null>(null)
function openDrivers(v: VehicleData) {
  driverVehicle.value = v
  driverDialog.value = true
}

// Pauses
const pauseByVehicle = computed(() => new Map(vehicles.value.map(v => [v.id, relevantPause(pauses.value, v.id, today.value)])))
const pauseOf = (v: VehicleData) => pauseByVehicle.value.get(v.id) ?? null
const pauseDialog = ref(false)
const pauseVehicle = ref<VehicleData | null>(null)
function openPause(v: VehicleData) {
  pauseVehicle.value = v
  pauseDialog.value = true
}
async function pauseChanged() {
  await reload()
}

// "Connect a phone" (setup QR code for Buspilot Crew)
const phoneDialog = ref(false)

// "Connect a phone that stays in this bus" (per vehicle without sign-in)
const busPhoneDialog = ref(false)
const busPhoneVehicle = ref<VehicleData | null>(null)
function openBusPhone(v: VehicleData) {
  busPhoneVehicle.value = v
  busPhoneDialog.value = true
}
// The dialog's vehicle follows reloads.
watch(vehicles, (list) => {
  const current = busPhoneVehicle.value
  if (current) busPhoneVehicle.value = list.find(v => v.id === current.id) ?? current
})

// Bus screen (per active vehicle)
const screenDialog = ref(false)
const screenVehicle = ref<VehicleData | null>(null)
function openScreen(v: VehicleData) {
  screenVehicle.value = v
  screenDialog.value = true
}

// Dialog
const dialog = ref(false)
const editing = ref<VehicleData | null>(null)
const name = ref('')
const capacity = ref<string>('')
const active = ref(true)
const signIn = ref(true)
// The read-only tracker ID in the dialog follows the sign-in switch: turning
// sign-in off means a device kept in the bus, whose ID the Buspilot team sets.
const dialogHasTracker = computed(() => hasTracker({ sign_in_required: signIn.value }, trackerOf(editing.value)))
const busy = ref(false)
function openDialog(v: VehicleData | null) {
  editing.value = v
  name.value = v?.name ?? ''
  capacity.value = v?.capacity ? String(v.capacity) : ''
  active.value = v?.active ?? true
  signIn.value = v?.sign_in_required ?? true
  dialog.value = true
}
const capacityValue = computed(() => (capacity.value.trim() === '' ? null : Number(capacity.value)))
const valid = computed(() => !!name.value.trim() && (capacityValue.value === null || (Number.isInteger(capacityValue.value) && capacityValue.value > 0)))

async function save() {
  if (!valid.value || !op.currentId.value) return
  busy.value = true
  // Only the columns editors may write: never the device ID.
  // sign_in_required only from owners: the schema refuses a change by others.
  const values = {
    name: name.value.trim(),
    capacity: capacityValue.value,
    active: active.value,
    ...(op.isOwner.value ? { sign_in_required: signIn.value } : {}),
  }
  const { error: err } = editing.value
    ? await supabase.from('vehicle').update(values).eq('id', editing.value.id)
    : await supabase.from('vehicle').insert({ ...values, operator_id: op.currentId.value })
  busy.value = false
  if (err) return notify.error(err)
  notify.success(t('common.saved'))
  dialog.value = false
  await reload()
}
</script>

<template>
  <div>
    <PageHeader :title="t('vehicles.title')">
      <v-btn variant="tonal" prepend-icon="mdi-cellphone-link" data-testid="connect-phone" @click="phoneDialog = true">{{ t('vehicles.connectPhone') }}</v-btn>
      <v-btn color="primary" prepend-icon="mdi-plus" @click="openDialog(null)">{{ t('vehicles.new') }}</v-btn>
    </PageHeader>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>

    <!-- Also after a failed load: a number being typed stays (office#11). -->
    <BusCountCard
      v-if="busCountFor && busCountFor === op.currentId.value"
      :key="busCountFor"
      :declared="declaredBuses" class="mb-4" @saved="n => declaredBuses = n" />

    <v-alert v-if="vehiclesFull" type="info" variant="tonal" density="compact" class="mb-4" data-testid="vehicles-plan-full">
      {{ t('plan.vehiclesFull', { max: new Intl.NumberFormat(locale).format(planUsage?.entitlements.max_vehicles ?? 0) }) }}
      <NuxtLink to="/plan" class="ms-1">{{ t('plan.seePlan') }}</NuxtLink>
    </v-alert>
    <PausedRunNotice v-if="usageMonth && !error" :rows="monthUsage" :month="usageMonth" />

    <v-card v-if="vehicles.length > 0" border flat>
      <v-table data-testid="vehicles-table">
        <thead>
          <tr>
            <th>{{ t('vehicles.name') }}</th>
            <th>{{ t('vehicles.capacity') }}</th>
            <th v-if="showTrackers">{{ t('vehicles.trackerId') }}</th>
            <th>{{ t('vehicles.signIn') }}</th>
            <th>{{ t('vehicles.stateLabel') }}</th>
            <th>{{ t('drivers.title') }}</th>
            <th>{{ t('vehicles.pause.column') }}</th>
            <th>{{ t('vehicles.active') }}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="v in vehicles" :key="v.id">
            <td>
              {{ v.name }}
              <div v-if="screenOf(screens, v.id)" class="text-caption text-medium-emphasis text-no-wrap" data-testid="vehicle-bus-screen">
                <v-icon icon="mdi-tablet" size="x-small" /> {{ t('vehicles.busScreen') }}
              </div>
            </td>
            <td class="tabular">{{ v.capacity ?? '—' }}</td>
            <td v-if="showTrackers" class="tabular" data-testid="vehicle-tracker">
              <span v-if="trackerOf(v)?.is_bus_phone" data-testid="vehicle-bus-phone">{{ t('vehicles.busPhone') }}</span>
              <span v-else-if="trackerOf(v)">{{ trackerOf(v)!.tracker_id }}</span>
              <span v-else-if="hasTracker(v, null)" class="text-medium-emphasis">{{ t('vehicles.trackerNotSet') }}</span>
              <template v-else>
                <span class="text-medium-emphasis" aria-hidden="true">—</span>
                <span class="d-sr-only">{{ t('vehicles.noTracker') }}</span>
              </template>
            </td>
            <td data-testid="vehicle-sign-in">
              <StatusChip :tone="v.sign_in_required ? 'primary' : 'unknown'">{{ v.sign_in_required ? t('vehicles.signInRequired') : t('vehicles.noSignIn') }}</StatusChip>
            </td>
            <td>
              <StatusChip :tone="stateOf(v).tone">{{ stateOf(v).label }}</StatusChip>
              <div v-if="stateOf(v).detail" class="text-caption text-medium-emphasis">{{ stateOf(v).detail }}</div>
            </td>
            <td>
              <div class="d-flex flex-wrap align-center ga-1" data-testid="vehicle-drivers">
                <v-chip v-for="d in driversOf(v)" :key="d" size="small" variant="tonal" prepend-icon="mdi-card-account-details-outline">{{ driverLabel(d) }}</v-chip>
                <span v-if="driversOf(v).length === 0" class="text-caption text-medium-emphasis">{{ t('drivers.anyDriver') }}</span>
                <v-btn size="small" variant="text" icon="mdi-account-edit" :aria-label="t('drivers.assign')" :title="t('drivers.assign')" data-testid="assign-drivers" @click="openDrivers(v)" />
              </div>
            </td>
            <td data-testid="vehicle-pause">
              <div class="d-flex align-center ga-1">
                <div v-if="pauseOf(v)">
                  <StatusChip tone="unknown">{{ pauseOf(v)!.state === 'paused' ? t('vehicles.pause.chipPaused') : t('vehicles.pause.chipUpcoming') }}</StatusChip>
                  <div class="text-caption text-medium-emphasis text-no-wrap">
                    {{ pauseOf(v)!.pause.paused_until
                      ? t('vehicles.pause.span', { from: shortDate(pauseOf(v)!.pause.paused_from), until: shortDate(pauseOf(v)!.pause.paused_until!) })
                      : t('vehicles.pause.spanOpen', { from: shortDate(pauseOf(v)!.pause.paused_from) }) }}
                  </div>
                </div>
                <template v-else>
                  <span class="text-medium-emphasis" aria-hidden="true">—</span>
                  <span class="d-sr-only">{{ t('vehicles.pause.none') }}</span>
                </template>
                <v-btn
                  v-if="op.isOwner.value"
                  size="small"
                  variant="text"
                  :icon="pauseOf(v) ? 'mdi-play-circle-outline' : 'mdi-pause-circle-outline'"
                  :aria-label="pauseOf(v) ? t('vehicles.pause.endButton', { vehicle: v.name }) : t('vehicles.pause.button', { vehicle: v.name })"
                  :title="pauseOf(v) ? t('vehicles.pause.endButton', { vehicle: v.name }) : t('vehicles.pause.button', { vehicle: v.name })"
                  data-testid="pause-vehicle"
                  @click="openPause(v)"
                />
              </div>
            </td>
            <td><v-icon :icon="v.active ? 'mdi-check' : 'mdi-minus'" :aria-label="v.active ? t('common.yes') : t('common.no')" /></td>
            <td class="text-right text-no-wrap">
              <v-btn
                v-if="!v.sign_in_required"
                size="small"
                variant="text"
                icon="mdi-qrcode"
                :aria-label="t('vehicles.connectBusPhone')"
                :title="t('vehicles.connectBusPhone')"
                data-testid="connect-bus-phone"
                @click="openBusPhone(v)"
              />
              <v-btn
                v-if="v.active || screenOf(screens, v.id)"
                size="small"
                variant="text"
                icon="mdi-tablet"
                :aria-label="t('vehicles.busScreen')"
                :title="t('vehicles.busScreen')"
                data-testid="bus-screen-action"
                @click="openScreen(v)"
              />
              <v-btn size="small" variant="text" icon="mdi-pencil" :aria-label="t('common.edit')" @click="openDialog(v)" />
            </td>
          </tr>
        </tbody>
      </v-table>
    </v-card>
    <EmptyState v-else-if="!loading" icon="mdi-bus" :title="t('vehicles.empty')" />

    <VehicleUsageCard
      v-if="op.currentId.value && vehicles.length > 0 && !error"
      :today="today"
      :declared="declaredBuses"
      :current="monthUsage"
      :current-error="monthUsageError"
      :current-loading="loading"
      class="mt-4"
    />
    <VehiclePauseDialog v-model="pauseDialog" :vehicle="pauseVehicle" :pause="pauseVehicle ? (pauseOf(pauseVehicle)?.pause ?? null) : null" :today="today" @changed="pauseChanged" />

    <PhoneSetupDialog v-model="phoneDialog" />
    <BusScreenDialog v-model="screenDialog" :vehicle="screenVehicle" :screen="screenVehicle ? screenOf(screens, screenVehicle.id) : null" @changed="reload" />
    <BusPhoneDialog v-model="busPhoneDialog" :vehicle="busPhoneVehicle" :connected="!!trackerOf(busPhoneVehicle)?.is_bus_phone" @changed="reload" />
    <DriverVehicleDialog v-model="driverDialog" :vehicle="driverVehicle" :drivers="drivers" :assigned="driverVehicle ? driversOf(driverVehicle) : []" :label-of="driverLabel" @saved="reload" />

    <v-dialog v-model="dialog" max-width="480">
      <v-card :title="editing ? t('vehicles.edit') : t('vehicles.new')">
        <v-card-text>
          <v-text-field v-model="name" :label="t('vehicles.name')" :maxlength="TEXT_MAX.shortName" :counter="TEXT_MAX.shortName" autofocus />
          <v-text-field v-model="capacity" type="number" min="1" :label="t('vehicles.capacity')" />
          <v-text-field
            v-if="dialogHasTracker"
            :model-value="trackerOf(editing)?.is_bus_phone ? t('vehicles.busPhone') : (trackerOf(editing)?.tracker_id ?? '')"
            :label="t('vehicles.trackerId')"
            :placeholder="t('vehicles.trackerNotSet')"
            :hint="t('vehicles.trackerHint')"
            persistent-hint
            persistent-placeholder
            readonly
            disabled
            data-testid="tracker-id"
          />
          <v-switch v-model="active" color="primary" :label="t('vehicles.active')" class="mt-2" hide-details />
          <v-alert v-if="vehiclesFull && active && (!editing || !editing.active)" type="info" variant="tonal" density="compact" class="mt-2" data-testid="vehicle-dialog-plan-full">
            {{ t('plan.vehiclesFull', { max: new Intl.NumberFormat(locale).format(planUsage?.entitlements.max_vehicles ?? 0) }) }}
          </v-alert>
          <v-switch
            v-model="signIn"
            color="primary"
            :label="t('vehicles.signInRequired')"
            :disabled="!op.isOwner.value"
            :hint="op.isOwner.value ? (signIn ? t('vehicles.signInHint') : t('vehicles.noSignInHint')) : t('vehicles.signInOwnerOnly')"
            persistent-hint
            data-testid="sign-in-switch"
          />
          <v-alert v-if="signIn && trackerOf(editing)" type="warning" variant="tonal" density="compact" class="mt-2" data-testid="sign-in-tracker-warning">{{ t('vehicles.signInTrackerWarning') }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="dialog = false">{{ t('common.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" @click="save">{{ t('common.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
