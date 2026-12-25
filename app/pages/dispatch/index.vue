<script setup lang="ts">
// The plan for a day (配車, office#24, first step): who drives which vehicle
// when, and with which trips, with a warning for what clashes. Buspilot Crew
// offers a driver their plan at check-in; what really happened is in the
// shift log. Trips can be chosen once the engine has made them (today and
// tomorrow; live trips earlier). Regular weeks come from the weekly plan
// (dispatch/week.vue); "swap" gives one day's shifts to someone else.
import type { PlanContext, PlannedShift, PlanWarning, SwapKind } from '~/utils/dayPlan'

definePageMeta({ roles: ['owner', 'editor'] })

const { t, locale } = useI18n()
const op = useOperator()

const todayNow = () => dateInTimeZone(new Date(), op.timezone.value)
const today = ref(todayNow())
const date = ref(today.value)
const { loading, error, refresh, reload, loaded, vehicles, around, shifts, trips, laterTrips, bookings, inactiveVehicles, staffNames, mayDrive } = useDayPlan(date)

// Left open overnight, or an operator in another time zone: what "today" is moves on.
function updateToday() {
  today.value = todayNow()
}
watch([loading, op.timezone], updateToday)
onMounted(() => document.addEventListener('visibilitychange', updateToday))
onUnmounted(() => document.removeEventListener('visibilitychange', updateToday))

const past = computed(() => date.value < today.value)
const dayTitle = computed(() => (/^\d{4}-\d{2}-\d{2}$/.test(date.value)
  ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(`${date.value}T00:00:00Z`))
  : ''))
function pick(value: string | null) {
  // A cleared or half-typed date keeps the day shown.
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) date.value = value
}

const context = computed<PlanContext>(() => ({ shifts: around.value, trips: trips.value, bookings: bookings.value, inactiveVehicles: inactiveVehicles.value, mayDrive }))
const cards = computed(() => shifts.value.map(s => ({
  shift: s,
  trips: s.tripIds.flatMap(id => trips.value.get(id) ?? []).sort(byStart),
  later: s.laterTripIds.flatMap(id => laterTrips.value.get(id) ?? []).sort((a, b) => a.start - b.start),
  // The past is not planned any more.
  warnings: past.value ? [] : planWarnings(s, context.value),
})))
const open = computed(() => unplannedTrips(trips.value.values(), shifts.value))
const noPerson = computed(() => tripsWithoutPerson(trips.value, shifts.value))
const tripsLater = computed(() => date.value > addDays(today.value, 1))
const toCheck = computed(() => cards.value.filter(c => c.warnings.length > 0).length)

const time = (iso: string) => plannedInput(iso, date.value, op.timezone.value) || formatClock(iso, op.timezone.value)
const personLabel = (id: string | null) => (id ? staffNames.label(id) : t('dayPlan.noPerson'))
const vehicleName = (id: string | null) => (id ? vehicles.value.find(v => v.id === id)?.name ?? '—' : t('dayPlan.noVehicle'))
const people = computed(() => [...staffNames.staff.value]
  .sort((a, b) => Number(a.role !== 'driver') - Number(b.role !== 'driver'))
  .map(s => ({ id: s.user_id, label: staffNames.label(s.user_id) })))

function warningText(w: PlanWarning): string {
  switch (w.kind) {
    case 'person':
      return t('dayPlan.warn.person', { vehicle: vehicleName(w.other.vehicle_id), from: time(w.other.starts_at), to: time(w.other.ends_at) })
    case 'vehicle':
      return t('dayPlan.warn.vehicle', { person: personLabel(w.other.user_id), from: time(w.other.starts_at), to: time(w.other.ends_at) })
    case 'vehicleBooked':
    case 'vehicleAway':
      return t(`dayPlan.warn.${w.kind}`, { span: formatSpan(w.booking, op.timezone.value), purpose: w.booking.purpose })
    case 'personBooked':
      return t('dayPlan.warn.personBooked', { span: formatSpan(w.booking, op.timezone.value), vehicle: vehicleName(w.booking.vehicle_id) })
    case 'mayNotDrive':
    case 'vehicleInactive':
      return t(`dayPlan.warn.${w.kind}`)
    case 'tripOtherVehicle':
      return t('dayPlan.warn.tripOtherVehicle', { trip: w.trip.label, vehicle: vehicleName(w.trip.vehicle_id) })
    case 'tripsOverlap':
      return t('dayPlan.warn.tripsOverlap', { trip: w.trip.label, other: w.other.label })
    default:
      return t(`dayPlan.warn.${w.kind}`, { trip: w.trip.label })
  }
}

const dialog = ref(false)
const selected = shallowRef<PlannedShift | null>(null)
function edit(shift: PlannedShift | null) {
  selected.value = shift
  dialog.value = true
}

const swapDialog = ref(false)
const swapStart = shallowRef<Record<SwapKind, string | null> | null>(null)
function swap(start: Record<SwapKind, string | null> | null) {
  swapStart.value = start
  swapDialog.value = true
}
</script>

<template>
  <div>
    <PageHeader :title="t('dayPlan.title')" :subtitle="t('dayPlan.subtitle')">
      <v-btn variant="text" prepend-icon="mdi-refresh" :loading="loading" data-testid="plan-reload" @click="reload">{{ t('common.refresh') }}</v-btn>
      <v-btn variant="text" prepend-icon="mdi-calendar-week" to="/dispatch/week" data-testid="plan-week">{{ t('weekPlan.title') }}</v-btn>
      <v-btn variant="tonal" prepend-icon="mdi-swap-horizontal" :disabled="!loaded || past || shifts.length === 0" data-testid="plan-swap" @click="swap(null)">{{ t('dayPlan.swap.button') }}</v-btn>
      <v-btn color="primary" prepend-icon="mdi-plus" :disabled="!loaded || past" data-testid="plan-new" @click="edit(null)">{{ t('dayPlan.new') }}</v-btn>
    </PageHeader>

    <div class="d-flex flex-wrap align-center ga-2 mb-4">
      <v-btn icon="mdi-chevron-left" variant="text" :aria-label="t('dayPlan.previousDay')" data-testid="plan-prev" @click="date = addDays(date, -1)" />
      <v-text-field :model-value="date" type="date" :label="t('dayPlan.date')" density="compact" hide-details style="max-width: 180px" data-testid="plan-date" @update:model-value="pick" />
      <v-btn icon="mdi-chevron-right" variant="text" :aria-label="t('dayPlan.nextDay')" data-testid="plan-next" @click="date = addDays(date, 1)" />
      <v-btn variant="text" :disabled="date === today" data-testid="plan-today" @click="date = todayNow()">{{ t('dayPlan.today') }}</v-btn>
      <h2 class="text-subtitle-1 font-weight-bold" data-testid="plan-day">{{ dayTitle }}</h2>
    </div>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-2" />
    <v-alert v-if="past" type="info" variant="tonal" density="compact" class="mb-4" data-testid="plan-past">{{ t('dayPlan.past') }}</v-alert>
    <v-alert v-else-if="toCheck > 0" type="warning" variant="tonal" density="compact" class="mb-4" data-testid="plan-to-check">{{ t('dayPlan.toCheck', { n: toCheck }) }}</v-alert>

    <template v-if="loaded">
      <p v-if="!past" class="text-body-2 text-medium-emphasis mb-4" data-testid="plan-crew-is-told">{{ t('dayPlan.crewIsTold') }}</p>
      <v-card v-for="c in cards" :key="c.shift.id" border flat class="mb-3" data-testid="planned-shift">
        <v-card-text>
          <div class="d-flex flex-wrap align-center ga-3">
            <span class="tabular font-weight-bold">{{ time(c.shift.starts_at) }}–{{ time(c.shift.ends_at) }}</span>
            <span :class="{ 'text-medium-emphasis': !c.shift.user_id }"><v-icon icon="mdi-account" size="small" /> {{ personLabel(c.shift.user_id) }}</span>
            <span :class="{ 'text-medium-emphasis': !c.shift.vehicle_id }"><v-icon icon="mdi-bus" size="small" /> {{ vehicleName(c.shift.vehicle_id) }}</span>
            <v-chip v-if="c.shift.weekly_shift_id" size="x-small" variant="tonal" data-testid="plan-from-week">{{ t(c.shift.changed_by_hand ? 'dayPlan.changedByHand' : 'dayPlan.fromWeek') }}</v-chip>
            <v-spacer />
            <v-btn
              v-if="!past && (c.shift.user_id || c.shift.vehicle_id)"
              size="small"
              variant="text"
              icon="mdi-swap-horizontal"
              :aria-label="`${t('dayPlan.swap.button')}: ${time(c.shift.starts_at)} ${personLabel(c.shift.user_id)}`"
              data-testid="plan-swap-one"
              @click="swap({ person: c.shift.user_id, vehicle: c.shift.vehicle_id })"
            />
            <v-btn v-if="!past" size="small" variant="text" icon="mdi-pencil" :aria-label="`${t('common.edit')}: ${time(c.shift.starts_at)} ${personLabel(c.shift.user_id)}`" data-testid="plan-edit" @click="edit(c.shift)" />
          </div>
          <div v-if="c.trips.length > 0" class="d-flex flex-wrap ga-1 mt-2">
            <v-chip v-for="trip in c.trips" :key="trip.id" size="small" variant="tonal">{{ trip.label }}</v-chip>
          </div>
          <div v-if="c.later.length > 0" class="d-flex flex-wrap align-center ga-1 mt-2" data-testid="plan-later-trips">
            <v-chip v-for="trip in c.later" :key="trip.label" size="small" variant="outlined">{{ trip.label }}</v-chip>
            <span class="text-caption text-medium-emphasis">{{ t('dayPlan.laterTrips') }}</span>
          </div>
          <p v-if="c.shift.note" class="text-body-2 text-medium-emphasis mt-2" style="white-space: pre-line">{{ c.shift.note }}</p>
          <ul v-if="c.warnings.length > 0" class="mt-2 pl-0" style="list-style: none" data-testid="plan-warnings">
            <li v-for="(w, i) in c.warnings" :key="i" class="text-body-2"><v-icon icon="mdi-alert" color="warning" size="small" /> {{ warningText(w) }}</li>
          </ul>
        </v-card-text>
      </v-card>
      <EmptyState v-if="cards.length === 0" icon="mdi-clipboard-account-outline" :title="t('dayPlan.empty')" :text="past ? '' : t('dayPlan.emptyText')" />

      <section v-if="!past" class="mt-6" data-testid="plan-open-trips">
        <h2 class="text-subtitle-1 font-weight-bold mb-1">{{ t('dayPlan.openTrips', { n: open.length }) }}</h2>
        <p v-if="tripsLater" class="text-body-2 text-medium-emphasis mb-2" data-testid="plan-trips-later">{{ t('dayPlan.tripsLater') }}</p>
        <div v-if="open.length > 0" class="d-flex flex-wrap ga-1">
          <v-chip v-for="trip in open" :key="trip.id" size="small" variant="outlined" data-testid="plan-open-trip">{{ trip.label }}</v-chip>
        </div>
        <p v-else-if="trips.size > 0 && noPerson === 0 && !tripsLater" class="text-body-2" data-testid="plan-all">{{ t('dayPlan.allPlanned') }}</p>
        <p v-if="noPerson > 0" class="text-body-2 mt-2" data-testid="plan-no-person">{{ t('dayPlan.tripsNoPerson', { n: noPerson }) }}</p>
      </section>
    </template>

    <PlannedShiftDialog
      v-model="dialog"
      :shift="selected"
      :date="date"
      :context="context"
      :day-shifts="shifts"
      :vehicles="vehicles"
      :people="people"
      :person-label="personLabel"
      :warning-text="warningText"
      @saved="refresh"
    />
    <SwapDialog
      v-model="swapDialog"
      :start="swapStart"
      :date="date"
      :context="context"
      :day-shifts="shifts"
      :vehicles="vehicles"
      :people="people"
      :person-label="personLabel"
      :vehicle-label="vehicleName"
      :warning-text="warningText"
      :time="time"
      @saved="refresh"
    />
  </div>
</template>
