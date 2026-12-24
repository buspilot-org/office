<script setup lang="ts">
// Quiet notes above the shift log (office#189): two drivers' shifts overlap
// on the same bus, because one of them was started without signal. Nobody
// did anything wrong, so no alert colour. "Sorted out" puts a note away
// and changes no shift.
import type { ShiftRow } from '~/utils/shiftLog'
import type { OverlapNote } from '~/utils/shiftOverlap'

const props = defineProps<{
  notes: readonly OverlapNote[]
  /** The shifts of the log, to tell whether riders miss the bus's position now. */
  shifts: readonly ShiftRow[]
  name: (userId: string | null) => string
  /** The note being put away. */
  busyId: string | null
}>()
defineEmits<{ resolve: [id: string] }>()

const { t } = useI18n()
const op = useOperator()

function line(n: OverlapNote): string {
  const { from, to } = overlapTimes(n, op.timezone.value)
  const values = { vehicle: n.vehicle_name, a: props.name(n.driver_user_id), b: props.name(n.other_driver_user_id), from }
  return to ? t('shiftOverlap.line', { ...values, to }) : t('shiftOverlap.lineOpen', values)
}
</script>

<template>
  <section v-if="notes.length > 0" class="mb-4" :aria-label="t('shiftOverlap.title')" data-testid="shift-overlaps">
    <v-card v-for="n in notes" :key="n.id" border flat class="mb-2" data-testid="shift-overlap" :data-note-id="n.id">
      <v-card-text class="d-flex ga-3">
        <v-icon icon="mdi-account-multiple-outline" class="text-medium-emphasis" />
        <div class="text-body-2">
          <div class="font-weight-bold">{{ t('shiftOverlap.title') }}</div>
          <div class="mb-2" data-testid="shift-overlap-line">{{ line(n) }}</div>
          <p v-if="hidesPosition(n, shifts)" class="mb-2" data-testid="shift-overlap-riders">{{ t('shiftOverlap.riders') }}</p>
          <p class="mb-3">{{ t('shiftOverlap.whatToDo') }}</p>
          <v-btn
            size="small"
            variant="tonal"
            prepend-icon="mdi-check"
            :loading="busyId === n.id"
            :disabled="busyId !== null && busyId !== n.id"
            data-testid="shift-overlap-resolve"
            @click="$emit('resolve', n.id)"
          >
            {{ t('shiftOverlap.sortedOut') }}
          </v-btn>
        </div>
      </v-card-text>
    </v-card>
  </section>
</template>
