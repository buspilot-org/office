<script setup lang="ts">
// The times of one trip of a new timetable (office#216).
import type { DocStopTime, DocTrip } from '~/utils/newTimetable'

const props = defineProps<{ trip: DocTrip | null, title: string, stopName: (key: string) => string, busy: boolean }>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ save: [stops: DocStopTime[]] }>()
const { t } = useI18n()

const rows = ref<{ key: string, arrival: string, departure: string }[]>([])
watch(open, (isOpen) => {
  if (isOpen) rows.value = (props.trip?.stops ?? []).map(([key, a, d]) => ({ key, arrival: a, departure: d ?? '' }))
}, { immediate: true })
const wrong = (v: string) => v.trim() !== '' && documentTime(v) === null
/** Without a time the trip passes the stop. */
const stops = computed(() => rows.value.flatMap((r): DocStopTime[] => {
  const [a, d] = [r.arrival.trim(), r.departure.trim()]
  if (!a && !d) return []
  return [a && d && a !== d ? [r.key, a, d] : [r.key, a || d]]
}))
const valid = computed(() => rows.value.every(r => !wrong(r.arrival) && !wrong(r.departure)) && stops.value.length >= 2)
</script>

<template>
  <v-dialog v-model="open" max-width="560" scrollable :persistent="busy">
    <v-card data-testid="timetable-trip-dialog">
      <v-card-title class="text-wrap">{{ title }}</v-card-title>
      <v-card-text>
        <p class="text-body-2 mb-3">{{ t('newTimetable.trip.hint') }}</p>
        <!-- Headings, not labels in the fields: a field's label would hide the stop from a screen reader. -->
        <div class="d-flex ga-2 mb-1 text-caption text-medium-emphasis" aria-hidden="true">
          <span class="flex-grow-1" />
          <span style="width: 110px">{{ t('newTimetable.trip.time') }}</span>
          <span style="width: 110px">{{ t('newTimetable.trip.departure') }}</span>
        </div>
        <!-- On a phone the name stands on a line of its own. -->
        <div v-for="(r, i) in rows" :key="i" class="d-flex flex-wrap align-center ga-2 mb-2">
          <span style="flex: 1 1 160px">{{ stopName(r.key) }}</span>
          <div class="d-flex ga-2 ms-auto">
            <v-text-field v-model="r.arrival" single-line :aria-label="`${stopName(r.key)} ${t('newTimetable.trip.time')}`" :error="wrong(r.arrival)" density="compact" hide-details style="width: 110px; flex: none" />
            <v-text-field v-model="r.departure" single-line :aria-label="`${stopName(r.key)} ${t('newTimetable.trip.departure')}`" :error="wrong(r.departure)" density="compact" hide-details style="width: 110px; flex: none" />
          </div>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" :disabled="busy" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" data-testid="save-trip" @click="emit('save', stops)">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
