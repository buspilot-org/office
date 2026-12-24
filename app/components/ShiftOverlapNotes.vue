<script setup lang="ts">
// Quiet notes above the shift log (office#189): two drivers' shifts overlap
// on the same bus, because a start or an end made without signal reached the
// server late. Nobody did anything wrong, so no alert colour. "Sorted out" puts a note away
// and changes no shift.
import type { ShiftRow } from '~/utils/shiftLog'
import type { OverlapNote } from '~/utils/shiftOverlap'

const props = defineProps<{
  notes: readonly OverlapNote[]
  /** The shifts the notes are about, to tell whether riders miss the bus's position now. */
  shifts: readonly ShiftRow[]
  /** The shifts the log lists: a note may be about earlier or later days. */
  listed: readonly ShiftRow[]
  name: (userId: string | null) => string
  /** The note being put away. */
  busyId: string | null
}>()
defineEmits<{ resolve: [id: string], showDay: [iso: string] }>()

const { t } = useI18n()
const op = useOperator()

const isListed = (n: OverlapNote) => [n.shift_id, n.other_shift_id].every(id => props.listed.some(s => s.id === id))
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
          <h2 class="text-body-2 font-weight-bold">{{ t('shiftOverlap.title') }}</h2>
          <div :id="`overlap-${n.id}`" class="mb-2" data-testid="shift-overlap-line">{{ line(n) }}</div>
          <p v-if="hidesPosition(n, shifts)" class="mb-2" data-testid="shift-overlap-riders">{{ t('shiftOverlap.riders') }}</p>
          <p class="mb-3">{{ t('shiftOverlap.whatToDo') }}</p>
          <v-btn
            size="small"
            variant="tonal"
            prepend-icon="mdi-check"
            :loading="busyId === n.id"
            :disabled="busyId !== null && busyId !== n.id"
            :aria-describedby="`overlap-${n.id}`"
            data-testid="shift-overlap-resolve"
            @click="$emit('resolve', n.id)"
          >
            {{ t('shiftOverlap.sortedOut') }}
          </v-btn>
          <v-btn
            v-if="n.overlap_from && !isListed(n)"
            class="ms-2"
            size="small"
            variant="text"
            :aria-describedby="`overlap-${n.id}`"
            data-testid="shift-overlap-show"
            @click="$emit('showDay', n.overlap_from)"
          >
            {{ t('shiftOverlap.showDay') }}
          </v-btn>
        </div>
      </v-card-text>
    </v-card>
  </section>
</template>
