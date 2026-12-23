<script setup lang="ts">
// The times of the way back of a live trip (office#66): in the form, and on
// their own when the way there was saved but the way back was not.
import type { ReturnError } from '~/utils/liveTrip'

defineProps<{
  /** Riders see the trip, so it needs its arrival. */
  shared: boolean
  departureError: ReturnError | null
  arrivalError: ReturnError | null
}>()
const departure = defineModel<string>('departure', { required: true })
const arrival = defineModel<string>('arrival', { required: true })
const { t } = useI18n()
</script>

<template>
  <div class="d-flex flex-wrap align-start ga-2">
    <v-text-field v-model="departure" :label="t('live.returnDeparture')" placeholder="15:00" :error-messages="departureError ? [t(`live.errors.${departureError}`)] : []" hide-details="auto" style="min-width: 150px; max-width: 280px" data-testid="live-return-departure" />
    <v-text-field v-model="arrival" :label="shared ? t('live.returnArrival') : t('live.returnArrivalOptional')" placeholder="17:30" :error-messages="arrivalError ? [t(`live.errors.${arrivalError}`)] : []" hide-details="auto" style="min-width: 150px; max-width: 280px" data-testid="live-return-arrival" />
  </div>
</template>
