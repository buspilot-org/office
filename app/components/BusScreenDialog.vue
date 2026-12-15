<script setup lang="ts">
// A bus's screen (utils/busScreen.ts, server#269): connect one with a
// one-time code, see since when one is connected, disconnect it. Without a
// screen, opening the dialog makes a code at once; with one, a new code is
// made only on request, since using it replaces the current screen. The code
// lives only in this dialog. Support staff can disconnect but not make codes
// (the server refuses: the screen would outlive the support grant).
import type { Database } from '~/types/database.types'
import type { BusScreen, BusScreenCode } from '~/utils/busScreen'

type VehicleRow = Database['public']['Tables']['vehicle']['Row']

const props = defineProps<{ vehicle: VehicleRow | null, screen: BusScreen | null }>()
const open = defineModel<boolean>({ required: true })
// A code was made or the screen disconnected: reload the list.
const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()

type State = 'idle' | 'loading' | 'code' | 'failed'
const state = ref<State>('idle')
const code = ref<BusScreenCode | null>(null)
const busy = ref(false)
const confirmRevoke = ref(false)
const madeCode = ref(false)
const now = ref(new Date())
let timer: ReturnType<typeof setInterval> | null = null
// Answers of an older request (closed and opened again meanwhile) are dropped.
let request = 0

const supportOnly = computed(() => !!op.supportUntil.value)
// The server makes codes only for active vehicles; a stopped bus can still
// have a screen to disconnect.
const mayMakeCode = computed(() => !supportOnly.value && !!props.vehicle?.active)
const left = computed(() => (code.value ? minutesLeft(code.value.expiresAt, now.value) : 0))
const vehicleName = computed(() => props.vehicle?.name ?? '')

async function makeCode() {
  const v = props.vehicle
  if (!v || !mayMakeCode.value) return
  const mine = ++request
  state.value = 'loading'
  const { data, error } = await supabase.rpc('issue_bus_screen_code', { p_vehicle_id: v.id })
  if (mine !== request) return
  const parsed = error ? null : parseBusScreenCode(data)
  if (!parsed) {
    state.value = 'failed'
    return
  }
  madeCode.value = true
  code.value = parsed
  now.value = new Date()
  state.value = 'code'
}

async function revoke() {
  const v = props.vehicle
  if (!v) return
  busy.value = true
  const { error } = await supabase.rpc('revoke_bus_screen', { p_vehicle_id: v.id })
  busy.value = false
  confirmRevoke.value = false
  if (error) return notify.problem(t('busScreen.revokeFailed'))
  // One reload, not a second one when the dialog closes.
  madeCode.value = false
  notify.success(t('busScreen.revoked', { vehicle: v.name }))
  emit('changed')
  open.value = false
}

watch(open, (isOpen) => {
  if (isOpen) {
    code.value = null
    madeCode.value = false
    state.value = 'idle'
    now.value = new Date()
    // The countdown only while the dialog is open; no requests.
    timer = setInterval(() => { now.value = new Date() }, 15_000)
    if (!props.screen && mayMakeCode.value) void makeCode()
  }
  else {
    request++
    if (timer) clearInterval(timer)
    timer = null
    confirmRevoke.value = false
    // The screen may have used the code meanwhile.
    if (madeCode.value) emit('changed')
  }
}, { immediate: true })
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})
</script>

<template>
  <v-dialog v-model="open" max-width="480" scrollable>
    <v-card :title="t('busScreen.title', { vehicle: vehicleName })" data-testid="bus-screen">
      <v-card-text>
        <p v-if="screen" class="text-body-2 mb-3" data-testid="bus-screen-connected">
          <v-icon icon="mdi-check-circle" color="primary" size="small" class="me-1" />
          {{ t('busScreen.connectedSince', { date: formatDateTime(screen.created_at, op.timezone.value) }) }}
        </p>
        <p v-else class="text-body-2 mb-3">{{ t('busScreen.text', { vehicle: vehicleName }) }}</p>

        <v-alert v-if="supportOnly" type="info" variant="tonal" density="compact" class="mb-3" data-testid="bus-screen-support">{{ t('busScreen.supportNoCode') }}</v-alert>

        <div v-if="state === 'loading'" class="d-flex justify-center py-6">
          <v-progress-circular indeterminate color="primary" :aria-label="t('busScreen.loading')" />
        </div>

        <template v-else-if="state === 'failed'">
          <v-alert type="error" variant="tonal" density="compact" class="mb-3" data-testid="bus-screen-failed">{{ t('busScreen.failed') }}</v-alert>
          <v-btn v-if="mayMakeCode" variant="tonal" prepend-icon="mdi-refresh" data-testid="bus-screen-retry" @click="makeCode">{{ t('busScreen.retry') }}</v-btn>
        </template>

        <template v-else-if="state === 'code' && code">
          <p v-if="screen" class="text-body-2 mb-3">{{ t('busScreen.replaceHint') }}</p>
          <div
            class="bus-screen-code text-h4 text-center tabular py-4 mb-3 rounded border"
            :class="{ 'text-disabled': left === 0 }"
            data-testid="bus-screen-code"
          >{{ code.code }}</div>
          <v-alert v-if="left === 0" type="info" variant="tonal" density="compact" class="mb-3" data-testid="bus-screen-expired">{{ t('busScreen.expired') }}</v-alert>
          <p v-else class="text-body-2 mb-3" data-testid="bus-screen-expires">{{ t('busScreen.expires', { time: formatClock(code.expiresAt, op.timezone.value), n: left }) }}</p>
          <ol class="text-body-2 pl-5">
            <li>{{ t('busScreen.step1') }}</li>
            <li>{{ t('busScreen.step2') }}</li>
            <li>{{ t('busScreen.step3', { vehicle: vehicleName }) }}</li>
          </ol>
          <p class="text-caption text-medium-emphasis mt-3">{{ t('busScreen.keepPrivate') }}</p>
        </template>
      </v-card-text>
      <v-card-actions class="flex-wrap">
        <v-btn v-if="screen" variant="text" color="error" prepend-icon="mdi-link-off" data-testid="bus-screen-disconnect" @click="confirmRevoke = true">{{ t('busScreen.disconnect') }}</v-btn>
        <v-btn
          v-if="mayMakeCode && (state === 'code' || (screen && state === 'idle'))"
          variant="text"
          prepend-icon="mdi-refresh"
          data-testid="bus-screen-new-code"
          @click="makeCode"
        >{{ screen && state === 'idle' ? t('busScreen.connectOther') : t('busScreen.newCode') }}</v-btn>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.done') }}</v-btn>
      </v-card-actions>
    </v-card>
    <ConfirmDialog
      v-model="confirmRevoke"
      :title="t('busScreen.disconnectTitle', { vehicle: vehicleName })"
      :text="t('busScreen.disconnectText')"
      :confirm-label="t('busScreen.disconnectConfirm')"
      :busy="busy"
      @confirm="revoke"
    />
  </v-dialog>
</template>

<style scoped>
.bus-screen-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: 0.08em;
  user-select: all;
}
</style>
