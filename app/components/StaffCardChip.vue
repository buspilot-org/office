<script setup lang="ts">
// The state of a driver's staff card, in a few words.
import type { ChipTone } from '~/components/StatusChip.vue'
import type { StaffCard, StaffCardState } from '~/utils/staffCard'

const props = defineProps<{ card: Pick<StaffCard, 'state'> }>()
const { t } = useI18n()
const TONES: Record<StaffCardState, ChipTone> = {
  none: 'unknown', not_used_yet: 'primary', start_code_ended: 'delayed', active: 'on-time', waiting: 'delayed', locked: 'error',
}
const state = computed(() => knownCardState(props.card.state))
</script>

<template>
  <StatusChip :tone="state ? TONES[state] : 'unknown'" data-testid="staff-card-chip" :data-state="card.state">{{ t(`staffCards.chip.${state ?? 'unknown'}`) }}</StatusChip>
</template>
