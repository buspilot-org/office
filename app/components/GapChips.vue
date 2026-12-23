<script setup lang="ts">
// What a published route or stop still lacks (pages/gtfs.vue): what keeps the
// file from being published stands out from what is only worth adding.
import type { RouteGap, StopGap } from '~/utils/gtfs'

defineProps<{ gaps: readonly (StopGap | RouteGap)[] }>()
const { t } = useI18n()
</script>

<template>
  <div class="d-flex flex-wrap justify-end ga-1">
    <v-chip v-for="g in gaps" :key="g" size="small" label :color="blocksPublishing([g]) ? 'warning' : undefined">{{ t(`gtfs.gaps.${g}`) }}</v-chip>
  </div>
</template>
