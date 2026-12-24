<script setup lang="ts">
// One shared phone in "Connect a phone" (utils/sharedPhone.ts, server#390):
// ask for its name, show a QR code for this one phone, and say when it is
// registered. The code lives only here. Closing the dialog does not cancel
// it: cancelling removes the phone if it registered a moment before, and an
// unused code ends by itself after 30 minutes.
import type { Database } from '~/types/database.types'
import type { SharedPhoneCode } from '~/utils/sharedPhone'

const props = defineProps<{ payloadFor: (code: string) => ReturnType<typeof phoneSetupPayload> | null }>()
const emit = defineEmits<{
  /** A phone registered, or may have. */
  changed: []
  /** The server does not have shared phones yet. */
  missing: []
}>()

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()

type State = 'name' | 'code' | 'registered'
const state = ref<State>('name')
const name = ref('')
const busy = ref(false)
const problem = ref<string | null>(null)
const code = ref<SharedPhoneCode | null>(null)
const now = ref(new Date())
// When the code ends by this computer's clock, which may be wrong: counted
// from when the code arrived.
const endsAt = ref(0)
const step = useTemplateRef<HTMLElement>('step')
const done = useTemplateRef<HTMLElement>('done')

const cleanName = computed(() => cleanDisplayName(name.value))
const nameRules = [(v: string) => {
  const p = displayNameProblem(v)
  return p ? t(`staffName.${p}`, { max: DISPLAY_NAME_MAX }) : true
}]
const valid = computed(() => cleanName.value !== '' && !displayNameProblem(name.value))
const left = computed(() => (code.value ? minutesLeft(new Date(endsAt.value).toISOString(), now.value) : 0))
const result = computed(() => (code.value ? props.payloadFor(code.value.code) : null))

// The component goes when the dialog closes, the other kind of phone is
// chosen or the operator changes: answers after that are dropped.
let active = true

async function makeCode() {
  const operatorId = op.currentId.value
  if (!operatorId || !valid.value || busy.value) return
  busy.value = true
  problem.value = null
  const { data, error } = await supabase.rpc('issue_shared_phone_code', { p_operator_id: operatorId, p_name: cleanName.value })
  if (!active) return
  busy.value = false
  if (sharedPhonesMissing(error)) return emit('missing')
  const parsed = error ? null : parseSharedPhoneCode(data)
  if (!parsed) {
    problem.value = problemText(error)
    return
  }
  code.value = parsed
  now.value = new Date()
  endsAt.value = now.value.getTime() + CODE_MINUTES * 60_000
  failedAfterEnd = 0
  state.value = 'code'
  watchForPhone()
  // The button just pressed is gone: go on from the code.
  await nextTick()
  step.value?.focus()
}

function problemText(error: unknown): string {
  const limit = limitProblem(error)
  // Unused codes cannot be deleted by hand; they end by themselves.
  if (limit?.kind === 'perOperator' && limit.thing === 'shared_phone_codes') return t('sharedPhones.tooManyCodes')
  return limit ? limitMessage(limit, t, locale.value) : t('sharedPhones.failed')
}

// Is the phone registered? Asked every few seconds, only while a code is
// shown and the tab is visible, and no longer than the code works.
let timer: ReturnType<typeof setTimeout> | null = null
let asking = false
// Checks that failed after the code ended: a few more, the phone may be registered.
let failedAfterEnd = 0
function stopWatching() {
  if (timer) clearTimeout(timer)
  timer = null
}
function watchForPhone() {
  stopWatching()
  timer = setTimeout(check, REGISTERED_CHECK_MS)
}
async function check() {
  const c = code.value
  if (!c || state.value !== 'code' || asking) return
  now.value = new Date()
  // Coming back to the tab asks again (onVisible).
  if (document.visibilityState === 'hidden') return
  const last = now.value.getTime() > endsAt.value + REGISTERED_GRACE_MS
  asking = true
  // An error (no signal for a moment) counts as "not yet".
  const { data, error } = await supabase.from('shared_phone').select('id').eq('id', c.id).abortSignal(AbortSignal.timeout(10_000)).maybeSingle()
  asking = false
  if (!active || state.value !== 'code') return
  if (code.value?.id === c.id && data) {
    stopWatching()
    const focused = step.value?.contains(document.activeElement)
    state.value = 'registered'
    code.value = null
    emit('changed')
    if (focused) {
      await nextTick()
      done.value?.focus()
    }
  }
  else if (!last || code.value?.id !== c.id || (error && ++failedAfterEnd < 10)) {
    watchForPhone()
  }
}
function onVisible() {
  if (document.visibilityState !== 'visible' || state.value !== 'code') return
  stopWatching()
  void check()
}
onMounted(() => document.addEventListener('visibilitychange', onVisible))
onBeforeUnmount(() => {
  active = false
  stopWatching()
  document.removeEventListener('visibilitychange', onVisible)
  // The phone may have used the code since the last check.
  if (code.value) emit('changed')
})

function another() {
  name.value = ''
  code.value = null
  problem.value = null
  state.value = 'name'
}
</script>

<template>
  <v-form v-if="state === 'name'" data-testid="shared-phone-form" @submit.prevent="makeCode">
    <v-text-field
      v-model="name"
      :label="t('sharedPhones.name')"
      :hint="t('sharedPhones.nameHint')"
      persistent-hint
      :rules="nameRules"
      :counter="DISPLAY_NAME_MAX"
      autocomplete="off"
      autofocus
      class="mb-3"
      data-testid="shared-phone-name"
    />
    <v-alert v-if="problem" type="error" variant="tonal" density="compact" class="mb-3" data-testid="shared-phone-problem">{{ problem }}</v-alert>
    <v-btn type="submit" color="primary" variant="flat" prepend-icon="mdi-qrcode" :loading="busy" :disabled="!valid" data-testid="shared-phone-make">{{ t('sharedPhones.makeCode') }}</v-btn>
  </v-form>

  <div v-else-if="state === 'registered'" ref="done" tabindex="-1" class="step" data-testid="shared-phone-registered">
    <v-alert type="success" variant="tonal" class="mb-3">{{ t('sharedPhones.registered', { name: cleanName }) }}</v-alert>
    <p class="text-body-2 mb-3">{{ t('sharedPhones.registeredCheck') }}</p>
    <v-btn variant="tonal" prepend-icon="mdi-plus" data-testid="shared-phone-another" @click="another">{{ t('sharedPhones.another') }}</v-btn>
  </div>

  <div
    v-else
    ref="step"
    tabindex="-1"
    role="group"
    :aria-label="t('sharedPhones.qrLabel', { name: cleanName })"
    class="step"
  >
  <template v-if="left === 0">
    <v-alert type="info" variant="tonal" density="compact" class="mb-3" data-testid="shared-phone-expired">{{ t('sharedPhones.expired') }}</v-alert>
    <v-alert v-if="problem" type="error" variant="tonal" density="compact" class="mb-3" data-testid="shared-phone-problem">{{ problem }}</v-alert>
    <v-btn color="primary" variant="flat" prepend-icon="mdi-refresh" :loading="busy" data-testid="shared-phone-new-code" @click="makeCode">{{ t('sharedPhones.newCode') }}</v-btn>
  </template>

  <template v-else-if="result && 'payload' in result">
    <div class="text-subtitle-1 font-weight-bold text-center mb-2" style="overflow-wrap: anywhere">{{ cleanName }}</div>
    <div class="d-flex justify-center mb-3">
      <QrCode :value="result.payload" :size="280" :label="t('sharedPhones.qrLabel', { name: cleanName })" data-testid="shared-phone-qr" :data-payload="result.payload" />
    </div>
    <p class="text-body-2 text-center mb-3" data-testid="shared-phone-expires">{{ t('sharedPhones.expires', { time: formatClock(code!.expiresAt, op.timezone.value), n: left }) }}</p>
    <v-alert v-if="result.localOnly" type="warning" variant="tonal" density="compact" class="mb-3">{{ t('phoneSetup.localOnly') }}</v-alert>
    <ol class="text-body-2 pl-5">
      <li>{{ t('sharedPhones.step1') }}</li>
      <li>{{ t('sharedPhones.step2') }}</li>
      <li>{{ t('sharedPhones.step3') }}</li>
    </ol>
    <p class="text-body-2 mt-3">{{ t('sharedPhones.noChange') }}</p>
    <p class="text-caption text-medium-emphasis mt-3">{{ t('sharedPhones.keepPrivate') }}</p>
  </template>
  </div>
</template>

<style scoped>
.step:focus {
  outline: none;
}
</style>
