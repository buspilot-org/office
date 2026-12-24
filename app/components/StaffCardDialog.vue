<script setup lang="ts">
// One driver's staff card (server#391): its state, a new card (made and
// printed in StaffCardMakeDialog), a new start code, cancel, and the log.
// A new start code is shown only here and only once.
import type { Database } from '~/types/database.types'
import type { CardDriver, MadeCard } from '~/utils/staffCard'

const props = defineProps<{ driver: CardDriver | null, nameOf: (userId: string) => string }>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ make: [userId: string], changed: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()
const makeStaffCard = useMakeStaffCard()

// Kept while the dialog is open: when someone else removes the driver, what
// is shown (a start code, a message) stays until it is closed.
const shown = shallowRef<CardDriver | null>(null)
watch([open, () => props.driver], ([isOpen, driver]) => {
  if (!isOpen) shown.value = null
  else if (driver) shown.value = driver
}, { immediate: true })
const card = computed(() => shown.value?.card ?? null)
const state = computed(() => (card.value ? knownCardState(card.value.state) : null))
const hasCard = computed(() => !!card.value && card.value.state !== 'none')
const when = (iso: string | null) => formatDateTime(iso, op.timezone.value)
const about = computed(() => {
  const c = card.value
  if (!c) return ''
  return t(`staffCards.about.${state.value ?? 'unknown'}`, {
    date: when(c.start_code_expires_at),
    time: c.wait_until ? formatClock(c.wait_until, op.timezone.value) : '',
  })
})

const busy = ref(false)
const problem = ref<string | null>(null)
const code = ref<MadeCard | null>(null)
const codeDialog = ref(false)
const cancelDialog = ref(false)
const closeDialog = ref(false)
const step = useTemplateRef<HTMLElement>('step')
useLeaveGuard(() => !!code.value || busy.value)
// Read again after each change.
const logRun = ref(0)

function forget() {
  code.value = null
  problem.value = null
  codeDialog.value = false
  cancelDialog.value = false
  closeDialog.value = false
}
watch(open, (isOpen) => {
  forget()
  if (isOpen) logRun.value++
})
// Another operator: nothing of this one stays on the screen.
watch(op.currentId, () => {
  forget()
  open.value = false
})

async function newCode() {
  const operatorId = op.currentId.value
  const userId = shown.value?.userId
  if (!operatorId || !userId || busy.value) return
  busy.value = true
  problem.value = null
  const result = await makeStaffCard('make_start_code', operatorId, userId)
  busy.value = false
  codeDialog.value = false
  if (op.currentId.value !== operatorId || shown.value?.userId !== userId) return
  if ('made' in result) code.value = result.made
  else problem.value = t(`staffCards.problems.${result.problem}`)
  logRun.value++
  emit('changed')
  // The button that was pressed is gone: go on from the code.
  await nextTick()
  if (code.value) step.value?.focus()
}

async function cancel() {
  const operatorId = op.currentId.value
  const userId = shown.value?.userId
  if (!operatorId || !userId || busy.value) return
  busy.value = true
  problem.value = null
  const { error } = await supabase.rpc('cancel_staff_card', { p_operator_id: operatorId, p_user_id: userId })
  busy.value = false
  cancelDialog.value = false
  if (op.currentId.value !== operatorId || shown.value?.userId !== userId) return
  if (error) problem.value = t('staffCards.cancelFailed')
  else {
    // A start code shown for the card that has just ended is of no use.
    code.value = null
    notify.success(t('staffCards.cancelled'))
  }
  logRun.value++
  emit('changed')
}

function requestClose() {
  if (busy.value) return
  if (code.value) closeDialog.value = true
  else open.value = false
}
</script>

<template>
  <v-dialog :model-value="open" max-width="560" scrollable :persistent="busy || !!code" @update:model-value="requestClose">
    <v-card v-if="shown && card && op.currentId.value" data-testid="staff-card-dialog">
      <v-card-title class="text-wrap">{{ t('staffCards.buttonFor', { person: shown.name }) }}</v-card-title>
      <v-card-text>
        <v-alert v-if="problem" type="error" variant="tonal" density="compact" class="mb-4" data-testid="staff-card-problem">{{ problem }}</v-alert>
        <div v-if="code" ref="step" tabindex="-1" class="step">
          <p class="text-body-2 mb-3">{{ t('staffCards.codeMade') }}</p>
          <StaffCardCodes :codes="[{ userId: shown.userId, name: shown.name, card: code }]" class="mb-4" />
        </div>

        <template v-else>
          <StaffCardChip :card="card" />
          <p class="text-body-2 mt-2 mb-3" data-testid="staff-card-about">{{ about }}</p>
          <dl v-if="hasCard" class="facts text-body-2 mb-4">
            <dt>{{ t('staffCards.number') }}</dt><dd>{{ card.card_number }}</dd>
            <dt>{{ t('staffCards.madeAt') }}</dt><dd>{{ when(card.made_at) }}</dd>
            <dt>{{ t('staffCards.lastUsed') }}</dt><dd data-testid="staff-card-last-used">{{ card.last_used_at ? when(card.last_used_at) : t('staffCards.notUsed') }}</dd>
            <dt>{{ t('staffCards.wrongPins') }}</dt><dd data-testid="staff-card-wrong-pins">{{ t('staffCards.times', { n: card.wrong_pins_30_days }) }}</dd>
          </dl>
          <p v-if="shown.cardOnly" class="text-body-2 mb-3" data-testid="staff-card-only">{{ t('staffCards.cardOnly') }}</p>
          <v-alert v-if="!card.can_make" type="info" variant="tonal" density="compact" class="mb-3" data-testid="staff-card-not-yet">{{ t('staffCards.notYet') }}</v-alert>
          <div class="d-flex flex-wrap ga-2">
            <v-btn color="primary" :variant="state === 'none' ? 'flat' : 'tonal'" prepend-icon="mdi-card-plus-outline" :disabled="!card.can_make || busy" data-testid="staff-card-make" @click="emit('make', shown.userId)">{{ hasCard ? t('staffCards.makeNew') : t('staffCards.make') }}</v-btn>
            <v-btn v-if="hasCard" variant="tonal" prepend-icon="mdi-numeric" :disabled="busy" data-testid="staff-card-new-code" @click="codeDialog = true">{{ t('staffCards.newCode') }}</v-btn>
            <v-btn v-if="hasCard" variant="text" color="error" prepend-icon="mdi-card-remove-outline" :disabled="busy" data-testid="staff-card-cancel" @click="cancelDialog = true">{{ t('staffCards.cancel') }}</v-btn>
          </div>
        </template>

        <h3 class="text-subtitle-1 font-weight-bold mt-6 mb-1">{{ t('staffCards.log') }}</h3>
        <StaffCardLog :key="`${shown.userId}-${logRun}`" :operator-id="op.currentId.value" :user-id="shown.userId" :name-of="nameOf" />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" data-testid="staff-card-close" @click="requestClose">{{ t('common.close') }}</v-btn>
      </v-card-actions>
    </v-card>

    <ConfirmDialog v-model="codeDialog" :title="t('staffCards.newCodeTitle', { person: shown?.name ?? '' })" :text="t('staffCards.newCodeText')" :confirm-label="t('staffCards.newCode')" confirm-color="primary" :busy="busy" @confirm="newCode">
      <v-card-text v-if="shown?.inShift" class="pt-0"><v-alert type="warning" variant="tonal" density="compact" data-testid="staff-card-in-shift">{{ t('staffCards.inShift') }}</v-alert></v-card-text>
    </ConfirmDialog>
    <ConfirmDialog v-model="cancelDialog" :title="t('staffCards.cancelTitle', { person: shown?.name ?? '' })" :text="t(shown?.cardOnly ? 'staffCards.cancelTextCardOnly' : 'staffCards.cancelText')" :confirm-label="t('staffCards.cancelConfirm')" :cancel-label="t('staffCards.keep')" :busy="busy" @confirm="cancel">
      <v-card-text v-if="shown?.inShift" class="pt-0"><v-alert type="warning" variant="tonal" density="compact" data-testid="staff-card-in-shift">{{ t('staffCards.inShift') }}</v-alert></v-card-text>
    </ConfirmDialog>
    <ConfirmDialog v-model="closeDialog" :title="t('staffCards.closeTitle')" :text="t('staffCards.closeCodeText')" :confirm-label="t('staffCards.closeConfirm')" :cancel-label="t('staffCards.keep')" confirm-color="primary" @confirm="open = false" />
  </v-dialog>
</template>

<style scoped>
.step:focus {
  outline: none;
}
.facts {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 16px;
}
.facts dt {
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.facts dd {
  margin: 0;
}
</style>
