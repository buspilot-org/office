<script setup lang="ts">
// One checklist record in the shift log: who, when, which vehicle, the
// result, and the answers (failed ones highlighted). Owners and editors
// confirm a failed check here (confirm_checklist_record): confirming a failed
// blocking check lets that person start a shift again. A mistaken "no" on
// the short alcohol check is cleared by the person answering again
// (server#38): both records stay, the failed one says so. A record answered
// on a bus screen says so too (office#134): the name was picked there
// without a PIN.
import type { OptionLabel, RecordRow } from '~/utils/shiftLog'

const props = defineProps<{
  record: RecordRow
  /** A person's label for a user id. */
  name: (userId: string | null) => string
  optionLabel: OptionLabel
  confirming?: boolean
}>()
const emit = defineEmits<{ confirm: [id: string] }>()

const { t } = useI18n()
const op = useOperator()
const user = useSupabaseUser()
// Nobody clears their own failed blocking check (confirm_checklist_record).
const ownBlocking = computed(() => props.record.blocking_failed && !!props.record.user_id && props.record.user_id === user.value?.sub)
const text = useText()
const expanded = ref(false)

const answers = computed(() => readAnswers(props.record.answers))
const answerLabels = computed(() => ({ yes: t('common.yes'), no: t('common.no'), photos: (n: number) => t('checks.photoCount', { n }, n), pick: text }))
const failed = computed(() => !props.record.passed)

// Photos are read when the answers are opened, not for the whole list.
const photos = useChecklistPhotos(() => props.record.id)
watch(expanded, (isOpen) => {
  if (isOpen && answers.value.some(a => photoIds(a).length > 0)) photos.load()
})
</script>

<template>
  <div class="record pa-3" :class="{ 'record--failed': failed }" data-testid="check-record" :data-record-id="record.id">
    <div class="d-flex flex-wrap align-center ga-2">
      <StatusChip :tone="failed ? 'error' : 'on-time'">{{ failed ? t('checks.failed') : t('checks.passed') }}</StatusChip>
      <StatusChip v-if="record.blocking_failed && record.moment === 'shift_start'" tone="error">{{ t('checks.blocking') }}</StatusChip>
      <span class="font-weight-bold">{{ text(record.checklist_name) }}</span>
      <v-spacer />
      <v-btn size="small" variant="text" :append-icon="expanded ? 'mdi-chevron-up' : 'mdi-chevron-down'" data-testid="toggle-answers" @click="expanded = !expanded">{{ t('checks.answers') }}</v-btn>
    </div>
    <div class="text-body-2 text-medium-emphasis mt-1">
      {{ formatDateTime(record.checked_at, op.timezone.value) }} · {{ record.vehicle_name }} · {{ record.user_name || name(record.user_id) }} · {{ t(`moment.${record.moment}`) }}
    </div>
    <div v-if="recordOnBusScreen(record)" class="text-body-2 text-medium-emphasis mt-1" data-testid="record-bus-screen">
      <v-icon icon="mdi-tablet" size="small" /> {{ t('checks.busScreen') }}
    </div>
    <div v-if="failed" class="d-flex flex-wrap align-center ga-2 mt-2">
      <span v-if="answeredAgain(record)" class="text-body-2" data-testid="answered-again">
        <v-icon icon="mdi-refresh" size="small" /> {{ t('checks.answeredAgain', { time: formatDateTime(record.confirmed_at, op.timezone.value) }) }}
      </span>
      <span v-else-if="record.confirmed_at" class="text-body-2" data-testid="confirmed">
        <v-icon icon="mdi-check-decagram" size="small" /> {{ t('checks.confirmedBy', { person: name(record.confirmed_by), time: formatDateTime(record.confirmed_at, op.timezone.value) }) }}
      </span>
      <template v-else>
        <span class="text-body-2 text-error">{{ canAnswerAgain(record) ? t('checks.awaitingAnswerAgain') : record.blocking_failed && record.moment === 'shift_start' ? t('checks.awaitingBlocking') : t('checks.awaiting') }}</span>
        <span v-if="ownBlocking" class="text-body-2" data-testid="confirm-own">{{ canAnswerAgain(record) ? t('checks.confirmOwnAnswerAgain') : t('checks.confirmOwn') }}</span>
        <v-btn v-else size="small" color="primary" variant="flat" :loading="confirming" data-testid="confirm-record" @click="emit('confirm', record.id)">{{ t('checks.confirm') }}</v-btn>
      </template>
    </div>
    <v-table v-if="expanded" density="compact" class="mt-2 bg-transparent" data-testid="answers">
      <tbody>
        <tr v-for="(a, i) in answers" :key="i" :class="{ 'answer--failed': !a.ok }">
          <td>{{ text(a.label) }}</td>
          <td class="text-right">
            <v-icon v-if="!a.ok" icon="mdi-alert-circle" color="error" size="small" :aria-label="t('checks.failed')" />
            <ChecklistAnswerPhotos v-if="photoIds(a).length > 0" :ids="photoIds(a)" :label="text(a.label)" :source="photos" />
            <template v-else>{{ formatAnswer(a, answerLabels, optionLabel) || '—' }}</template>
          </td>
        </tr>
      </tbody>
    </v-table>
  </div>
</template>

<style scoped>
.record {
  border-left: 4px solid transparent;
}
.record--failed {
  border-left-color: var(--bp-error-text);
  background: var(--bp-error-tint);
}
.answer--failed td {
  color: var(--bp-error-text);
  font-weight: 700;
}
</style>
