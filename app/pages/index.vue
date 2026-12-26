<script setup lang="ts">
// Today: trip instances per vehicle with status, current stop and delay,
// warnings that need someone, and today's live (one-off) trips. Live state is
// written by the engine; until it runs, the page shows what the schedule
// says. Drivers see only their vehicles' trips (and trips any vehicle may
// run): the server filters trip instances; the schedule fallback follows the
// same rule with the driver's own driver_vehicle rows.
import type { ChipStatus, Warning } from '~/utils/today'
import type { LiveTripRow } from '~/components/LiveTripDialog.vue'
import type { TodayInstanceRow as InstanceRow, TomorrowTripRow } from '~/composables/useTodayData'

const { t, locale } = useI18n()
const config = useRuntimeConfig()
const op = useOperator()
const text = useText()
const { holidayOn } = useNationalHolidays()

// Live trips (their dialogs hold the refresh while open).
const liveDialog = ref(false)
const liveSelected = ref<LiveTripRow | null>(null)
const liveCopy = ref(false)
const pastOpen = ref(false)
// The dialog needs the vehicles, routes and audiences: without them a copy would lose some.
const liveReady = computed(() => (isDriver.value ? ownVehicleIds.value : audiences.value) !== null)
// An extra trip somebody is about to cancel, or to end when it is running (office#228).
const endingLive = ref<InstanceRow | null>(null)

// A timetable trip somebody is about to cancel (office#225).
const cancellingTrip = ref<TomorrowTripRow | null>(null)

// What is read when: see utils/todayRefresh (office#115).
const {
  today, now, instances, upcomingLive, tomorrowTrips, vehicles, states, shared, patternStops, plannedStops, plannedOnly,
  routes, patterns, stops, audiences, ownVehicleIds, isDriver, loading, error, reloadAll, reloadTrips, refresh,
} = useTodayData({ paused: () => liveDialog.value || !!endingLive.value || !!cancellingTrip.value, onMessages: () => {
  crewToday.value?.changed()
  linesToCheck.value?.changed()
} })

// Notes from the crew and late messages: owners and editors, not Buspilot support (the server keeps them closed to it).
const crewToday = ref<{ changed: () => void, refresh: () => Promise<void> } | null>(null)
const seesCrewMessages = computed(() => op.canEdit.value && !op.supportUntil.value)
const refreshAll = () => Promise.all([reloadAll(), crewToday.value?.refresh(), linesToCheck.value?.refresh(), timetableEnds.value?.refresh()])

// Recorded drives to check (office#219): one more when a live trip ends.
const linesToCheck = ref<{ changed: () => void, refresh: () => Promise<void> } | null>(null)
const linesCount = ref(0)
// Timetables that run out soon (office#217).
const timetableEnds = ref<{ refresh: () => Promise<void> } | null>(null)
const endsCount = ref(0)
const needsAttention = computed(() => warnings.value.length + (op.canEdit.value ? linesCount.value + endsCount.value : 0) > 0)
const liveStates = computed(() => instances.value.filter(i => i.kind === 'live' && !i.pattern_id).map(i => `${i.id} ${i.status}`).sort().join())
watch(liveStates, () => linesToCheck.value?.changed())

// The holiday table lists Japanese national holidays.
const holiday = computed(() => (today.value && op.timezone.value === 'Asia/Tokyo' ? holidayOn(today.value) : null))
const vehicleName = (id: string | null) => (id ? vehicles.value.find(v => v.id === id)?.name ?? '—' : t('today.noVehicle'))

/** Its own bus for the day, else the one that usually drives the trip. */
const tripVehicle = (i: TomorrowTripRow) => (!i.vehicle_id && i.usual?.vehicle_id
  ? t('today.usualVehicle', { vehicle: vehicleName(i.usual.vehicle_id) })
  : vehicleName(i.vehicle_id))
const dayLabel = (key: 'today.dayToday' | 'today.dayTomorrow', days: number) =>
  today.value ? t(key, { date: formatServiceDay(addDays(today.value, days), locale.value) }) : ''

const viewInstances = computed(() => instances.value.map(i => ({ ...i, start_time: i.trip?.start_time ?? null })))
const warnings = computed<Warning[]>(() =>
  computeWarnings(viewInstances.value, states.value, now.value, Number(config.public.stalePositionSeconds), shared.value),
)
const groups = computed(() => [...groupByVehicle(viewInstances.value).entries()])
/** Per bus that is outside its trips: what its card says (office#18). */
const offDutyText = computed(() => {
  const map = new Map<string, string>()
  for (const [id, list] of groups.value) {
    const off = id ? offDuty(states.value.find(s => s.vehicle_id === id), list, now.value, op.timezone.value) : null
    if (off) map.set(id!, off.endedAt ? t('today.offDutySince', { time: formatClock(off.endedAt, op.timezone.value) }) : t('today.offDuty'))
  }
  return map
})
const liveTrips = computed(() => [...instances.value.filter(i => i.kind === 'live'), ...upcomingLive.value])
const stopNameById = computed(() => new Map(stops.value.map(s => [s.id, s.name])))
const plannedOf = (instanceId: string) => plannedStops.value.filter(p => p.trip_instance_id === instanceId)
/** The sequences of a trip's stops in any order (server#120). */
function anyOrderOf(instanceId: string) {
  const planned = plannedOf(instanceId)
  return new Set(planned.slice(anyOrderStart(planned)).map(p => p.stop_sequence))
}

function stopName(inst: InstanceRow, sequence: number | null) {
  if (sequence === null) return null
  if (inst.kind === 'live' && !inst.pattern_id) {
    const planned = plannedOf(inst.id)
    const index = planned.findIndex(p => p.stop_sequence === sequence)
    return index >= 0 ? `${index + 1}. ${text(stopNameById.value.get(planned[index]!.stop_id))}` : null
  }
  const ps = patternStops.value.find(p => p.pattern_id === inst.pattern_id && p.stop_sequence === sequence)
  return ps ? `${sequence}. ${text(ps.stop?.name)}` : `${sequence}.`
}

function delay(inst: (typeof viewInstances.value)[number]) {
  if (inst.status !== 'active') return null
  if (inst.kind === 'live' && !inst.pattern_id) return liveDelayMinutes(inst.stop_events, plannedOf(inst.id))
  if (!inst.pattern_id) return null
  const offsets = new Map(patternStops.value.filter(p => p.pattern_id === inst.pattern_id).map(p => [p.stop_sequence, p.arrival_offset]))
  return delayMinutes(inst, offsets, op.timezone.value)
}

function tripLabel(inst: InstanceRow) {
  if (inst.kind === 'live') return text(inst.title) || t('today.liveTrip')
  return inst.trip ? formatTimeOfDay(inst.trip.start_time) : '—'
}

/** What each live trip row shows, by kind: a route-following trip or one with planned stops (office#16). */
const liveRows = computed(() => new Map(liveTrips.value.map((inst) => {
  const count = inst.pattern_id ? patternStops.value.filter(p => p.pattern_id === inst.pattern_id).length : 0
  const row = liveRowSummary(inst, plannedOf(inst.id), count, op.timezone.value)
  // null: "shown once the bus leaves", only for a trip that is still to leave.
  let times: string | null
  let next: string | null = null
  if (row.followsRoute) {
    if (row.started && row.ended) times = t('live.ranFromTo', { from: row.started, to: row.ended })
    else if (row.started) times = t('live.leftAt', { time: row.started })
    else if (inst.status !== 'planned') times = '—'
    else times = row.planned ? t('live.leavesAt', { time: row.planned }) : row.earliest ? t('live.leavesFrom', { time: row.earliest }) : null
    next = row.next ? t('live.nextStopAt', { time: row.next }) : null
  }
  else {
    times = row.from || row.to ? `${row.from ?? ''}–${row.to ?? ''}` : '—'
  }
  return [inst.id, { stops: row.stops, followsRoute: row.followsRoute, times, next }]
})))

/** The status chip of every listed trip (brand status colours) and its text. */
const chips = computed(() => {
  const unknown = new Set(warnings.value.map(w => w.tripInstanceId))
  const map = new Map<string, { status: ChipStatus, label: string }>()
  for (const inst of [...instances.value, ...upcomingLive.value]) {
    const minutes = delay({ ...inst, start_time: inst.trip?.start_time ?? null })
    const status = chipStatus(inst, minutes, unknown.has(inst.id), anyOrderOf(inst.id))
    const label = status === 'delayed'
      ? t('liveStatus.delayed', { n: minutes })
      // Ended on the way: stored as cancelled, but it did run (as in the history).
      : status === 'cancelled' && inst.started_at
        ? t('history.cancelled')
        : ['onTime', 'arriving', 'unknown'].includes(status) ? t(`liveStatus.${status}`) : t(`tripStatus.${status}`)
    map.set(inst.id, { status, label })
  }
  return map
})
const chip = (inst: { id: string }) => chips.value.get(inst.id) ?? { status: 'planned' as ChipStatus, label: '' }

// Live trips
const canCreateLive = computed(() => !isDriver.value || (ownVehicleIds.value?.length ?? 0) > 0)
/** A new trip, one to edit, or with `copy` a new one filled in from it (office#66). */
function openLive(inst: InstanceRow | null, copy = false) {
  liveSelected.value = inst
  liveCopy.value = copy
  liveDialog.value = true
}
</script>

<template>
  <div>
    <PageHeader :title="t('today.title')" :subtitle="today ? t('today.date', { date: today }) : ''">
      <v-btn variant="text" prepend-icon="mdi-refresh" :loading="loading" @click="refreshAll">{{ t('common.refresh') }}</v-btn>
      <v-btn v-if="canCreateLive" variant="tonal" prepend-icon="mdi-content-copy" :disabled="!liveReady" data-testid="copy-past-trip" @click="pastOpen = true">{{ t('live.copyPast') }}</v-btn>
      <v-btn v-if="canCreateLive" color="primary" prepend-icon="mdi-map-marker-path" :disabled="!liveReady" data-testid="new-live-trip" @click="openLive(null)">{{ t('live.new') }}</v-btn>
    </PageHeader>

    <FirstSteps />

    <v-alert v-if="holiday" type="info" variant="tonal" density="compact" icon="mdi-flag-variant" class="mb-4" data-testid="today-holiday">
      {{ t('today.holiday', { name: text(holiday.name) }) }}
    </v-alert>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>

    <section class="mb-6" :aria-label="t('today.warnings')">
      <h2 class="text-subtitle-1 mb-2">{{ t('today.warnings') }}</h2>
      <v-alert
        v-for="w in warnings"
        :key="`${w.kind}-${w.tripInstanceId}`"
        :type="w.kind === 'two_shifts' ? 'info' : 'warning'"
        variant="tonal"
        density="compact"
        class="mb-2"
        data-testid="warning"
      >
        <template v-if="w.kind === 'off_route'">
          {{ t('today.offRoute', { vehicle: vehicleName(w.vehicleId), since: formatClock(w.since, op.timezone.value) }) }}
        </template>
        <template v-else-if="w.kind === 'two_shifts'">
          {{ t('today.twoShifts', { vehicle: vehicleName(w.vehicleId) }) }}
          <NuxtLink to="/status" class="ms-1">{{ t('today.seeStatus') }}</NuxtLink>
        </template>
        <template v-else>
          {{ w.lastSeen
            ? t('today.stale', { vehicle: vehicleName(w.vehicleId), time: formatClock(w.lastSeen, op.timezone.value) })
            : t('today.noPosition', { vehicle: vehicleName(w.vehicleId) }) }}
        </template>
      </v-alert>
      <TimetableEnds v-if="op.canEdit.value" ref="timetableEnds" v-model:count="endsCount" />
      <LinesToCheck v-if="op.canEdit.value" ref="linesToCheck" v-model:count="linesCount" />
      <div v-if="!needsAttention" class="text-body-2 text-medium-emphasis">{{ t('today.noWarnings') }}</div>
    </section>

    <CrewToday v-if="seesCrewMessages" ref="crewToday" />

    <section v-if="liveTrips.length > 0" class="mb-6" :aria-label="t('live.title')">
      <h2 class="text-subtitle-1 mb-2">{{ t('live.title') }}</h2>
      <v-card border flat>
        <v-table density="compact" data-testid="live-trips">
          <thead>
            <tr>
              <th>{{ t('live.tripTitle') }}</th>
              <th>{{ t('live.date') }}</th>
              <th>{{ t('live.vehicle') }}</th>
              <th>{{ t('live.times') }}</th>
              <th>{{ t('live.stopsColumn') }}</th>
              <th>{{ t('live.visibleUntil') }}</th>
              <th>{{ t('today.status') }}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr v-for="inst in liveTrips" :key="inst.id">
              <td>
                {{ tripLabel(inst) }}
                <div v-if="inst.route" class="text-caption text-medium-emphasis">
                  <span class="color-swatch mr-1" :style="{ background: `#${routeColor(inst.route.color)}` }" />{{ text(inst.route.name) }}
                </div>
              </td>
              <td class="tabular">{{ inst.service_date === today ? t('live.today') : inst.service_date }}</td>
              <td>{{ vehicleName(inst.vehicle_id) }}</td>
              <td class="tabular" data-testid="live-trip-times">
                <span v-if="liveRows.get(inst.id)?.times">{{ liveRows.get(inst.id)?.times }}</span>
                <span v-else class="text-medium-emphasis">{{ t('live.timesAfterLeaving') }}</span>
                <div v-if="liveRows.get(inst.id)?.next" class="text-caption text-medium-emphasis">{{ liveRows.get(inst.id)?.next }}</div>
              </td>
              <td class="tabular" data-testid="live-trip-stops">
                {{ liveRows.get(inst.id)?.stops }}
                <div v-if="liveRows.get(inst.id)?.followsRoute" class="text-caption text-medium-emphasis">{{ t('live.followsRoute') }}</div>
              </td>
              <td class="tabular">{{ inst.visible_until ? `${dateInTimeZone(new Date(inst.visible_until), op.timezone.value)} ${formatClock(inst.visible_until, op.timezone.value)}` : '—' }}</td>
              <td><StatusChip :status="chip(inst).status">{{ chip(inst).label }}</StatusChip></td>
              <td class="text-right text-no-wrap">
                <v-btn v-if="canCreateLive" size="small" variant="text" icon="mdi-content-copy" :aria-label="t('live.copy')" :title="t('live.copy')" data-testid="copy-live-trip" @click="openLive(inst, true)" />
                <template v-if="inst.status === 'planned' || inst.status === 'active'">
                  <v-btn size="small" variant="text" icon="mdi-pencil" :aria-label="t('common.edit')" data-testid="edit-live-trip" @click="openLive(inst)" />
                  <v-btn v-if="inst.status === 'planned'" size="small" variant="text" color="error" icon="mdi-cancel" :aria-label="t('live.cancel')" :title="t('live.cancel')" data-testid="cancel-live-trip" @click="endingLive = inst" />
                  <!-- Running: its crew ends it in Crew; owners and editors can here. -->
                  <v-btn v-else-if="op.canEdit.value" size="small" variant="text" color="error" icon="mdi-stop-circle-outline" :aria-label="t('live.end')" :title="t('live.end')" data-testid="end-live-trip" @click="endingLive = inst" />
                </template>
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-card>
    </section>

    <section :aria-label="t('today.trips')">
      <h2 class="text-subtitle-1 mb-2">{{ t('today.trips') }}</h2>
      <h3 class="text-subtitle-2 mb-2" data-testid="day-today">{{ dayLabel('today.dayToday', 0) }}</h3>
      <v-row v-if="groups.length > 0">
        <v-col v-for="[vehicleId, list] in groups" :key="vehicleId ?? 'none'" cols="12" md="6" xl="4">
          <v-card border flat data-testid="vehicle-card">
            <v-card-item :prepend-icon="vehicleId ? 'mdi-bus' : 'mdi-bus-alert'" :title="vehicleName(vehicleId)">
              <template v-if="vehicleId && offDutyText.has(vehicleId)" #subtitle><span data-testid="off-duty">{{ offDutyText.get(vehicleId) }}</span></template>
            </v-card-item>
            <v-table density="compact">
              <thead>
                <tr>
                  <th>{{ t('today.time') }}</th>
                  <th>{{ t('today.route') }}</th>
                  <th>{{ t('today.status') }}</th>
                  <th>{{ t('today.currentStop') }}</th>
                  <th>{{ t('today.delay') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="inst in list" :key="inst.id">
                  <td class="tabular">{{ inst.planned_start ? `${plannedInput(inst.planned_start, inst.service_date, op.timezone.value)} ` : '' }}{{ tripLabel(inst) }}</td>
                  <td>
                    <span v-if="inst.route" class="color-swatch mr-1" :style="{ background: `#${routeColor(inst.route.color)}` }" />
                    {{ inst.route ? text(inst.route.name) : '—' }}
                  </td>
                  <!-- Beside the status, not in a last column: on a phone that one is out of sight. -->
                  <td class="text-no-wrap">
                    <StatusChip :status="chip(inst).status">{{ chip(inst).label }}</StatusChip>
                    <TripCancelButton v-if="op.canEdit.value && canCancelTrip(inst)" :time="tripLabel(inst)" @click="cancellingTrip = inst" />
                  </td>
                  <td>{{ stopName(inst, currentStopSequence(inst, anyOrderOf(inst.id))) ?? '—' }}</td>
                  <td class="tabular">
                    <template v-if="delay(inst) !== null">{{ t('today.minutes', { n: delay(inst) }) }}</template>
                    <template v-else>—</template>
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-card>
        </v-col>
      </v-row>
      <EmptyState
        v-else-if="!loading"
        icon="mdi-timer-sand"
        :title="t('today.noInstances')"
        :text="t('today.noInstancesText')"
      />

      <template v-if="plannedOnly.length > 0">
        <h3 class="text-subtitle-2 mt-6 mb-2">{{ t('today.plannedBySchedule') }}</h3>
        <v-table density="compact" class="border rounded" data-testid="planned-trips">
          <tbody>
            <tr v-for="trip in plannedOnly" :key="trip.id">
              <td class="tabular" style="width: 6rem">{{ formatTimeOfDay(trip.start_time) }}</td>
              <td>
                <span v-if="trip.route" class="color-swatch mr-1" :style="{ background: `#${routeColor(trip.route.color)}` }" />
                {{ trip.route ? text(trip.route.name) : '' }} · {{ trip.pattern }}
              </td>
            </tr>
          </tbody>
        </v-table>
      </template>

      <template v-if="tomorrowTrips">
        <h3 class="text-subtitle-2 mt-6 mb-2" data-testid="day-tomorrow">{{ dayLabel('today.dayTomorrow', 1) }}</h3>
        <TomorrowTrips :trips="tomorrowTrips" :vehicle-name="tripVehicle" :can-cancel="op.canEdit.value" @cancel="trip => cancellingTrip = trip" />
      </template>
    </section>

    <TripCancel v-model="cancellingTrip" :today="today" :vehicle-name="cancellingTrip ? tripVehicle(cancellingTrip) : ''" @changed="refresh" />
    <PastTripPicker v-model="pastOpen" :vehicles="vehicles" @copy="inst => openLive(inst, true)" />
    <LiveTripDialog
      v-model="liveDialog"
      :trip="liveSelected"
      :copy="liveCopy"
      :vehicles="vehicles"
      :routes="routes"
      :patterns="patterns"
      :stops="stops"
      :audiences="audiences"
      :own-vehicle-ids="ownVehicleIds"
      @saved="reloadTrips"
    />
    <LiveTripEnd v-model="endingLive" :name="endingLive ? tripLabel(endingLive) : ''" @changed="reloadTrips" />
  </div>
</template>
