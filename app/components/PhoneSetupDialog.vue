<script setup lang="ts">
// "Connect a phone": the setup QR code for Buspilot Crew (utils/phoneSetup.ts).
// One code per operator for people's own phones; the person signs in on the
// phone afterwards. A shared phone gets a code of its own (SharedPhoneSetup),
// unless the server does not have shared phones yet: then it gets the
// operator's code, as before.
import type { Database } from '~/types/database.types'

const open = defineModel<boolean>({ required: true })
/** The list of shared phones may have changed: load it again. */
const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const config = useRuntimeConfig()
const op = useOperator()
const phone = ref<PhoneKind>('personal')

// Does the server have shared phones? Asked once, when someone chooses one.
// 'maybe' when it could not be asked (no signal): the form shows, and making
// the code finds out (@missing).
const serverHas = ref<'unknown' | 'maybe' | 'yes' | 'no'>('unknown')
watch([open, phone], async ([isOpen, kind]) => {
  if (!isOpen || kind !== 'shelf' || serverHas.value === 'yes') return
  const { error } = await supabase.from('shared_phone').select('id').limit(1).abortSignal(AbortSignal.timeout(10_000))
  if (sharedPhonesMissing(error)) serverHas.value = 'no'
  else if (!error) serverHas.value = 'yes'
  else if (serverHas.value === 'unknown') serverHas.value = 'maybe'
})

function payloadFor(kind: PhoneKind, phoneCode?: string) {
  const o = op.operator.value
  if (!o) return null
  return phoneSetupPayload({
    supabaseUrl: config.public.supabase.url,
    supabaseKey: config.public.supabase.key,
    positionsUrl: positionsUrlFrom(config.public),
    operatorId: o.id,
    operatorName: pickText(o.name, o.languages[0] ?? 'ja', o.languages),
    phone: kind,
    phoneCode,
  })
}
const result = computed(() => payloadFor(phone.value))
</script>

<template>
  <v-dialog v-model="open" max-width="480" scrollable>
    <v-card :title="t('phoneSetup.title')" data-testid="phone-setup">
      <v-card-text>
        <v-btn-toggle v-model="phone" mandatory density="compact" variant="outlined" divided class="mb-3">
          <v-btn value="personal" size="small" data-testid="phone-personal">{{ t('phoneSetup.personal') }}</v-btn>
          <v-btn value="shelf" size="small" data-testid="phone-shelf">{{ t('phoneSetup.shelf') }}</v-btn>
        </v-btn-toggle>
        <p class="text-body-2 mb-1">{{ phone === 'shelf' ? t('phoneSetup.shelfText') : t('phoneSetup.text') }}</p>
        <div class="text-caption text-medium-emphasis mb-4">{{ phone === 'shelf' ? t('phoneSetup.shelfHint') : t('phoneSetup.personalHint') }}</div>

        <v-alert v-if="result && 'problem' in result" type="info" variant="tonal" density="compact" data-testid="phone-setup-problem">{{ t(`phoneSetup.problem.${result.problem}`) }}</v-alert>
        <div v-else-if="phone === 'shelf' && serverHas === 'unknown'" class="d-flex justify-center py-6">
          <v-progress-circular indeterminate color="primary" :aria-label="t('sharedPhones.loading')" />
        </div>
        <!-- The server makes no codes for support: the phone would outlive the support time. -->
        <v-alert v-else-if="phone === 'shelf' && serverHas !== 'no' && op.supportUntil.value" type="info" variant="tonal" density="compact" data-testid="shared-phone-support">{{ t('sharedPhones.supportNoCode') }}</v-alert>
        <SharedPhoneSetup
          v-else-if="phone === 'shelf' && serverHas !== 'no'"
          :key="op.currentId.value ?? ''"
          :payload-for="(code: string) => payloadFor('shelf', code)"
          @changed="emit('changed')"
          @missing="serverHas = 'no'"
        />
        <template v-else-if="result">
          <div class="d-flex justify-center mb-3">
            <QrCode :value="result.payload" :size="280" :label="t('phoneSetup.qrLabel')" data-testid="phone-setup-qr" :data-payload="result.payload" />
          </div>
          <v-alert v-if="result.localOnly" type="warning" variant="tonal" density="compact" class="mb-3" data-testid="phone-setup-local">{{ t('phoneSetup.localOnly') }}</v-alert>
          <ol class="text-body-2 pl-5">
            <li>{{ t('phoneSetup.step1') }}</li>
            <li>{{ t('phoneSetup.step2') }}</li>
            <li>{{ t('phoneSetup.step3') }}</li>
          </ol>
          <p v-if="phone === 'personal'" class="text-caption text-medium-emphasis mt-3" data-testid="phone-setup-print">{{ t('phoneSetup.noSecrets') }}</p>
        </template>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.done') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
