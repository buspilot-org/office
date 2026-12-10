<script setup lang="ts">
// Below the plan card on /plan: empty in Office. A build that uses Office as
// a Nuxt layer replaces this component (same path) to add its own content,
// such as a link to its billing page (office#125).
import type { PlanUsage } from '~/utils/plan'

defineProps<{ usage: PlanUsage }>()
</script>

<template>
  <!-- Nothing in Office itself. -->
  <div v-if="false" />
</template>
