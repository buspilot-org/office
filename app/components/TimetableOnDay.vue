<script setup lang="ts">
// The finished timetable of one route on a chosen day (office#217): stops
// down, trips across, as on a printed timetable.
import type { NationalHoliday } from '~/composables/useNationalHolidays'
import type { TimetableDoc } from '~/utils/newTimetable'

const props = defineProps<{ doc: TimetableDoc, from: string, until: string, holidays: readonly NationalHoliday[] }>()
const { t, locale } = useI18n()
const text = useText()

const date = ref(props.from)
watch(() => [props.from, props.until], () => {
  if (date.value < props.from || date.value > props.until) date.value = props.from
})
const routeKey = ref(props.doc.routes[0]?.key ?? '')
watch(() => props.doc, (doc) => {
  if (!doc.routes.some(r => r.key === routeKey.value)) routeKey.value = doc.routes[0]?.key ?? ''
})
const routeItems = computed(() => props.doc.routes.map(r => ({ value: r.key, title: text(r.name) || r.key })))
const valid = computed(() => /^\d{4}-\d{2}-\d{2}$/.test(date.value) && date.value >= props.from && date.value <= props.until)
const stopNames = computed(() => new Map(props.doc.stops.map(s => [s.key, text(s.name) || s.key])))
const grids = computed(() => (valid.value ? timetableOn(props.doc, routeKey.value, date.value, props.holidays) : []))
const holiday = computed(() => props.holidays.find(h => h.date === date.value) ?? null)
const ends = (stops: string[]) => t('newTimetable.fromTo', { from: stopNames.value.get(stops[0] ?? '') ?? '', to: stopNames.value.get(stops.at(-1) ?? '') ?? '' })
/** "08:36", or "08:36–08:38" where the bus waits. */
const time = (a: number | null, d: number | null) => (a === null || d === null ? '?' : a === d ? formatTimeOfDay(a) : `${formatTimeOfDay(a)}–${formatTimeOfDay(d)}`)
</script>

<template>
  <div>
    <div class="d-flex flex-wrap ga-3 mb-3">
      <v-text-field v-model="date" type="date" :min="from" :max="until" :label="t('schedule.preview.date')" style="max-width: 220px" hide-details data-testid="new-timetable-day" />
      <v-select v-if="routeItems.length > 1" v-model="routeKey" :items="routeItems" :label="t('today.route')" style="max-width: 360px" hide-details data-testid="new-timetable-day-route" />
    </div>
    <div v-if="valid" class="text-body-2 mb-2">
      {{ formatServiceDay(date, locale) }}<template v-if="holiday"> · {{ text(holiday.name) }}</template>
    </div>
    <div v-if="!valid" class="text-body-2 text-medium-emphasis">{{ t('newTimetable.dayOutside', { from: formatServiceDay(from, locale), until: formatServiceDay(until, locale) }) }}</div>
    <div v-else-if="grids.length === 0" class="text-body-2 text-medium-emphasis" data-testid="new-timetable-day-none">{{ t('newTimetable.dayNone') }}</div>
    <v-card v-for="g in grids" :key="g.key" border flat class="mb-3">
      <v-table density="compact" data-testid="new-timetable-grid">
        <caption class="text-left text-subtitle-2 pa-2">{{ ends(g.stops) }}</caption>
        <tbody>
          <tr v-for="(stop, i) in g.stops" :key="i">
            <th scope="row" class="text-no-wrap">{{ stopNames.get(stop) }}</th>
            <td v-for="c in g.columns" :key="c.trip" class="tabular text-no-wrap">{{ time(c.times[i]!.arrival, c.times[i]!.departure) }}</td>
          </tr>
        </tbody>
      </v-table>
    </v-card>
  </div>
</template>
