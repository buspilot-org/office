<script setup lang="ts">
// Tomorrow's timetable trips on the Today page (office#225), by start; owners
// and editors can cancel one. A cancelled trip stays in the list.
import type { TomorrowTripRow } from '~/composables/useTodayData'

/** `trips` null: not known (yet), so nothing is said about them. */
defineProps<{ trips: readonly TomorrowTripRow[] | null, vehicleName: (trip: TomorrowTripRow) => string, canCancel: boolean }>()
const emit = defineEmits<{ cancel: [trip: TomorrowTripRow] }>()
const { t } = useI18n()
const text = useText()
const startOf = (trip: TomorrowTripRow) => (trip.trip ? formatTimeOfDay(trip.trip.start_time) : '—')
</script>

<template>
  <v-card v-if="trips" border flat>
    <v-table v-if="trips.length > 0" density="compact" data-testid="tomorrow-trips">
      <thead>
        <tr>
          <th>{{ t('today.time') }}</th>
          <th>{{ t('today.route') }}</th>
          <th>{{ t('today.status') }}</th>
          <th v-if="canCancel"><span class="d-sr-only">{{ t('common.actions') }}</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="trip in trips" :key="trip.id" data-testid="tomorrow-trip">
          <td class="tabular">{{ startOf(trip) }}</td>
          <td>
            <span v-if="trip.route" class="color-swatch mr-1" :style="{ background: `#${routeColor(trip.route.color)}` }" />
            {{ trip.route ? text(trip.route.name) : '—' }}
            <div class="text-caption text-medium-emphasis">{{ vehicleName(trip) }}</div>
          </td>
          <td><StatusChip :status="trip.status">{{ t(`tripStatus.${trip.status}`) }}</StatusChip></td>
          <td v-if="canCancel" class="text-right">
            <TripCancelButton v-if="canCancelTrip(trip)" :time="startOf(trip)" @click="emit('cancel', trip)" />
          </td>
        </tr>
      </tbody>
    </v-table>
    <v-card-text v-else class="text-medium-emphasis" data-testid="tomorrow-none">{{ t('today.tomorrowNone') }}</v-card-text>
  </v-card>
</template>
