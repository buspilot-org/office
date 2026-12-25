<script setup lang="ts">
/** "Cancel this trip" in a row of the Today page; `time` tells the rows apart for screen readers. */
defineProps<{ time: string }>()
const { t } = useI18n()
</script>

<template>
  <v-btn size="small" variant="text" color="error" icon="mdi-cancel" :aria-label="t('today.cancelTripOf', { time })" :title="t('today.cancelTrip')" data-testid="cancel-trip" />
</template>
