<script setup lang="ts">
// The weekly plan (office#202): a regular week entered once. The server
// fills the day plan two weeks ahead (server#429); a day changed by hand
// there stays as it is.
import type { WeekContext, WeeklyShift, WeekWarning } from '~/utils/weekPlan'

definePageMeta({ roles: ['owner', 'editor'] })

const { t, locale } = useI18n()
const op = useOperator()
const { loading, error, refresh, reload, loaded, shifts, trips, vehicles, inactiveVehicles, staffNames, mayDrive } = useWeekPlan()

const today = computed(() => dateInTimeZone(new Date(), op.timezone.value))
const context = computed<WeekContext>(() => ({ shifts: shifts.value, trips: trips.value, inactiveVehicles: inactiveVehicles.value, mayDrive }))
const cards = computed(() => shifts.value.map((s) => {
  const over = !!s.end_date && s.end_date < today.value
  return {
    shift: s,
    over,
    trips: s.tripIds.flatMap(id => trips.value.get(id) ?? []).sort(byWeekTripStart),
    warnings: over ? [] : weekWarnings(s, context.value),
  }
}).sort((a, b) => Number(a.over) - Number(b.over)))
const open = computed(() => openWeekTrips(trips.value.values(), shifts.value, today.value))

const daysText = (mask: number) => weekdaysToIndexes(mask).map(i => t(`weekday.short.${i}`)).join(t('weekPlan.dayComma'))
const span = (s: WeeklyShift) => `${formatTimeOfDay(s.start_time)}–${formatTimeOfDay(s.end_time)}`
const personLabel = (id: string | null) => (id ? staffNames.label(id) : t('dayPlan.noPerson'))
const vehicleName = (id: string | null) => (id ? vehicles.value.find(v => v.id === id)?.name ?? '—' : t('dayPlan.noVehicle'))
const people = computed(() => [...staffNames.staff.value]
  .sort((a, b) => Number(a.role !== 'driver') - Number(b.role !== 'driver'))
  .map(s => ({ id: s.user_id, label: staffNames.label(s.user_id) })))

function warningText(w: WeekWarning): string {
  switch (w.kind) {
    case 'person':
      return t('weekPlan.warn.person', { days: daysText(w.weekdays), vehicle: vehicleName(w.other.vehicle_id), span: span(w.other) })
    case 'vehicle':
      return t('weekPlan.warn.vehicle', { days: daysText(w.weekdays), person: personLabel(w.other.user_id), span: span(w.other) })
    case 'tripTaken':
      return t('weekPlan.warn.tripTaken', { trip: w.trip.label, days: daysText(w.weekdays), person: personLabel(w.other.user_id), span: span(w.other) })
    case 'tripOtherVehicle':
      return t('weekPlan.warn.tripOtherVehicle', { trip: w.trip.label, vehicle: vehicleName(w.trip.vehicle_id) })
    case 'tripNotRunning':
      return t('weekPlan.warn.tripNotRunning', { trip: w.trip.label })
    case 'tripsGone':
      return t('weekPlan.warn.tripsGone')
    case 'mayNotDrive':
    case 'vehicleInactive':
      return t(`dayPlan.warn.${w.kind}`)
    case 'tripsOverlap':
      return t('dayPlan.warn.tripsOverlap', { trip: w.trip.label, other: w.other.label })
    default:
      return t(`dayPlan.warn.${w.kind}`, { trip: w.trip.label })
  }
}
function datesText(s: WeeklyShift): string {
  const day = (d: string) => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))
  if (s.start_date && s.end_date) return t('weekPlan.dates.both', { from: day(s.start_date), until: day(s.end_date) })
  if (s.start_date) return t('weekPlan.dates.from', { from: day(s.start_date) })
  return s.end_date ? t('weekPlan.dates.until', { until: day(s.end_date) }) : ''
}

const dialog = ref(false)
const selected = shallowRef<WeeklyShift | null>(null)
function edit(shift: WeeklyShift | null) {
  selected.value = shift
  dialog.value = true
}
</script>

<template>
  <div>
    <PageHeader :title="t('weekPlan.title')" :subtitle="t('weekPlan.subtitle')">
      <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/dispatch" exact data-testid="week-back">{{ t('dayPlan.title') }}</v-btn>
      <v-btn variant="text" prepend-icon="mdi-refresh" :loading="loading" @click="reload">{{ t('common.refresh') }}</v-btn>
      <v-btn color="primary" prepend-icon="mdi-plus" :disabled="!loaded" data-testid="week-new" @click="edit(null)">{{ t('weekPlan.new') }}</v-btn>
    </PageHeader>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-2" />

    <template v-if="loaded">
      <p v-if="cards.length > 0" class="text-body-2 text-medium-emphasis mb-4">{{ t('weekPlan.howItFills') }} {{ t('dayPlan.crewIsTold') }}</p>
      <v-card v-for="c in cards" :key="c.shift.id" border flat class="mb-3" :class="{ 'text-medium-emphasis': c.over }" data-testid="weekly-shift">
        <v-card-text>
          <div class="d-flex flex-wrap align-center ga-3">
            <span class="font-weight-bold">{{ daysText(c.shift.weekdays) }}</span>
            <span class="tabular font-weight-bold">{{ span(c.shift) }}</span>
            <span :class="{ 'text-medium-emphasis': !c.shift.user_id }"><v-icon icon="mdi-account" size="small" /> {{ personLabel(c.shift.user_id) }}</span>
            <span :class="{ 'text-medium-emphasis': !c.shift.vehicle_id }"><v-icon icon="mdi-bus" size="small" /> {{ vehicleName(c.shift.vehicle_id) }}</span>
            <v-chip v-if="c.over" size="small" variant="tonal">{{ t('weekPlan.over') }}</v-chip>
            <v-spacer />
            <v-btn size="small" variant="text" icon="mdi-pencil" :aria-label="`${t('common.edit')}: ${daysText(c.shift.weekdays)} ${span(c.shift)} ${personLabel(c.shift.user_id)}`" data-testid="week-edit" @click="edit(c.shift)" />
          </div>
          <p v-if="datesText(c.shift)" class="text-body-2 text-medium-emphasis">{{ datesText(c.shift) }}</p>
          <div v-if="c.trips.length > 0" class="d-flex flex-wrap ga-1 mt-2">
            <v-chip v-for="trip in c.trips" :key="trip.id" size="small" variant="tonal">{{ trip.label }}</v-chip>
          </div>
          <p v-if="c.shift.note" class="text-body-2 text-medium-emphasis mt-2" style="white-space: pre-line">{{ c.shift.note }}</p>
          <ul v-if="c.warnings.length > 0" class="mt-2 pl-0" style="list-style: none" data-testid="week-warnings">
            <li v-for="(w, i) in c.warnings" :key="i" class="text-body-2"><v-icon icon="mdi-alert" color="warning" size="small" /> {{ warningText(w) }}</li>
          </ul>
        </v-card-text>
      </v-card>
      <EmptyState v-if="cards.length === 0" icon="mdi-calendar-week" :title="t('weekPlan.empty')" :text="t('weekPlan.emptyText')" />

      <section v-if="open.length > 0" class="mt-6" data-testid="week-open-trips">
        <h2 class="text-subtitle-1 font-weight-bold mb-1">{{ t('weekPlan.openTrips', { n: open.length }) }}</h2>
        <div class="d-flex flex-wrap ga-1">
          <v-chip v-for="x in open" :key="x.trip.id" size="small" variant="outlined" data-testid="week-open-trip">{{ t('weekPlan.openTrip', { trip: x.trip.label, days: daysText(x.weekdays) }) }}</v-chip>
        </div>
      </section>
    </template>

    <WeeklyShiftDialog
      v-model="dialog"
      :shift="selected"
      :context="context"
      :vehicles="vehicles"
      :people="people"
      :person-label="personLabel"
      :warning-text="warningText"
      @saved="refresh"
    />
  </div>
</template>
