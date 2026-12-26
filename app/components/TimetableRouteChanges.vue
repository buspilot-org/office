<script setup lang="ts">
// What a new timetable changes on one route (office#217): trips that change
// (an old one and the new one that takes over), end, are new or stay. Which
// new trip takes over from an old one can be chosen here.
import type { CalendarRow, TripRow } from '~/composables/useScheduleData'
import type { EndingTrip, RouteChanges, TimetableDoc } from '~/utils/newTimetable'

const props = defineProps<{
  changes: RouteChanges
  doc: TimetableDoc
  oldTrips: ReadonlyMap<string, TripRow>
  calendars: ReadonlyMap<string, CalendarRow>
  busy: boolean
  /** Saves the new trip for an ending one (null: none); true when it is done. */
  choose: (tripId: string, trip: number | null) => Promise<boolean>
}>()
const { t } = useI18n()
const text = useText()

const stopNames = computed(() => new Map(props.doc.stops.map(s => [s.key, text(s.name)])))
const dayNames = computed(() => new Map(props.doc.days.map(d => [d.key, d.name])))
const join = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ')
/** "07:35 · Hospital · Weekdays" */
function newLabel(i: number): string {
  const trip = props.doc.trips[i]
  if (!trip) return '—'
  const start = tripTimes(trip)[0]?.departure ?? null
  return join([start === null ? '?' : formatTimeOfDay(start), text(trip.headsign) || stopNames.value.get(trip.stops.at(-1)?.[0] ?? ''), dayNames.value.get(trip.days)])
}
function oldLabel(e: EndingTrip): string {
  const calendar = props.calendars.get(props.oldTrips.get(e.trip_id)?.service_calendar_id ?? '')
  return join([formatTimeOfDay(e.start_time), text(e.headsign), calendar?.name])
}
function difference(minutes: number | null): string {
  if (minutes === null) return ''
  if (minutes === 0) return t('newTimetable.sameTime')
  return minutes > 0 ? t('newTimetable.later', { n: minutes }) : t('newTimetable.earlier', { n: -minutes })
}

const rows = computed(() => [
  ...props.changes.changed.map(c => ({ ending: c.ending, pair: c.pair as typeof c.pair | null })),
  ...props.changes.gone.map(ending => ({ ending, pair: null })),
].sort((a, b) => a.ending.start_time - b.ending.start_time))

// Choosing another new trip.
const NONE = -1
const picking = shallowRef<EndingTrip | null>(null)
const pickOpen = computed({ get: () => !!picking.value, set: (v) => { if (!v) picking.value = null } })
const picked = ref<number>(NONE)
const items = computed(() => [{ value: NONE, title: t('newTimetable.noneTakesOver') }, ...props.changes.trips.map(i => ({ value: i, title: newLabel(i) }))])
function openPick(e: EndingTrip, trip: number | null) {
  picking.value = e
  picked.value = trip ?? NONE
}
async function savePick() {
  if (picking.value && await props.choose(picking.value.trip_id, picked.value === NONE ? null : picked.value)) picking.value = null
}
</script>

<template>
  <v-expansion-panel data-testid="route-changes">
    <v-expansion-panel-title>
      <div>
        <div class="text-subtitle-1">{{ text(changes.name) || changes.key }}</div>
        <div class="d-flex flex-wrap ga-1 mt-1">
          <v-chip v-if="!changes.routeId" size="small" color="primary" variant="tonal">{{ t('newTimetable.newRoute') }}</v-chip>
          <v-chip v-if="changes.changed.length" size="small" color="info" variant="tonal">{{ t('newTimetable.changedCount', { n: changes.changed.length }) }}</v-chip>
          <v-chip v-if="changes.gone.length" size="small" color="error" variant="tonal">{{ t('newTimetable.goneCount', { n: changes.gone.length }) }}</v-chip>
          <v-chip v-if="changes.added.length" size="small" color="success" variant="tonal">{{ t('newTimetable.addedCount', { n: changes.added.length }) }}</v-chip>
          <v-chip v-if="changes.unchanged.length" size="small" variant="tonal">{{ t('newTimetable.unchangedCount', { n: changes.unchanged.length }) }}</v-chip>
        </div>
      </div>
    </v-expansion-panel-title>
    <v-expansion-panel-text>
      <template v-if="rows.length > 0">
        <h3 class="text-subtitle-2">{{ t('newTimetable.oldAndNew') }}</h3>
        <p class="text-body-2 text-medium-emphasis mb-1">{{ t('newTimetable.pairHint') }}</p>
        <v-table density="compact" class="mb-4" data-testid="pairs">
          <thead>
            <tr>
              <th>{{ t('newTimetable.oldTrip') }}</th>
              <th>{{ t('newTimetable.newTrip') }}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.ending.trip_id">
              <td class="tabular">{{ oldLabel(r.ending) }}</td>
              <td class="tabular">
                <template v-if="r.pair">{{ newLabel(r.pair.trip) }} <span class="text-medium-emphasis">{{ difference(r.pair.minutes) }}</span></template>
                <span v-else class="text-error">{{ t('newTimetable.goneTrip') }}</span>
              </td>
              <td class="text-right">
                <v-btn v-if="changes.trips.length > 0" size="small" variant="text" :disabled="busy" :aria-label="t('newTimetable.changePairOf', { trip: oldLabel(r.ending) })" data-testid="change-pair" @click="openPick(r.ending, r.pair?.trip ?? null)">{{ t('newTimetable.changePair') }}</v-btn>
              </td>
            </tr>
          </tbody>
        </v-table>
      </template>
      <template v-if="changes.added.length > 0">
        <h3 class="text-subtitle-2">{{ t('newTimetable.addedTrips') }}</h3>
        <ul class="tabular mb-4 ps-5" data-testid="added-trips"><li v-for="i in changes.added" :key="i">{{ newLabel(i) }}</li></ul>
      </template>
      <template v-if="changes.unchanged.length > 0">
        <h3 class="text-subtitle-2">{{ t('newTimetable.unchangedTrips') }}</h3>
        <ul class="tabular ps-5" data-testid="unchanged-trips"><li v-for="i in changes.unchanged" :key="i">{{ newLabel(i) }}</li></ul>
      </template>

      <v-dialog v-model="pickOpen" max-width="480" :persistent="busy">
        <v-card :title="t('newTimetable.pickTitle')">
          <v-card-text>
            <p class="mb-3">{{ t('newTimetable.pickText', { trip: picking ? oldLabel(picking) : '' }) }}</p>
            <v-autocomplete v-model="picked" :items="items" :label="t('newTimetable.newTrip')" data-testid="pick-trip" />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" :disabled="busy" @click="pickOpen = false">{{ t('common.cancel') }}</v-btn>
            <v-btn color="primary" variant="flat" :loading="busy" data-testid="save-pair" @click="savePick">{{ t('common.save') }}</v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </v-expansion-panel-text>
  </v-expansion-panel>
</template>
