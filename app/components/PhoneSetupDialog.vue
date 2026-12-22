<script setup lang="ts">
// "Connect a phone": the setup QR code for Buspilot Crew (utils/phoneSetup.ts).
// One code per operator; the person signs in on the phone afterwards.
const open = defineModel<boolean>({ required: true })

const { t } = useI18n()
const config = useRuntimeConfig()
const op = useOperator()
const phone = ref<PhoneKind>('personal')

const result = computed(() => {
  const o = op.operator.value
  if (!o) return null
  return phoneSetupPayload({
    supabaseUrl: config.public.supabase.url,
    supabaseKey: config.public.supabase.key,
    positionsUrl: positionsUrlFrom(config.public),
    operatorId: o.id,
    operatorName: pickText(o.name, o.languages[0] ?? 'ja', o.languages),
    phone: phone.value,
  })
})
</script>

<template>
  <v-dialog v-model="open" max-width="480" scrollable>
    <v-card :title="t('phoneSetup.title')" data-testid="phone-setup">
      <v-card-text>
        <p class="text-body-2 mb-3">{{ t('phoneSetup.text') }}</p>
        <v-btn-toggle v-model="phone" mandatory density="compact" variant="outlined" divided class="mb-1">
          <v-btn value="personal" size="small" data-testid="phone-personal">{{ t('phoneSetup.personal') }}</v-btn>
          <v-btn value="shelf" size="small" data-testid="phone-shelf">{{ t('phoneSetup.shelf') }}</v-btn>
        </v-btn-toggle>
        <div class="text-caption text-medium-emphasis mb-4">{{ phone === 'shelf' ? t('phoneSetup.shelfHint') : t('phoneSetup.personalHint') }}</div>
        <template v-if="result && 'payload' in result">
          <div class="d-flex justify-center mb-3">
            <QrCode :value="result.payload" :size="280" :label="t('phoneSetup.qrLabel')" data-testid="phone-setup-qr" :data-payload="result.payload" />
          </div>
          <v-alert v-if="result.localOnly" type="warning" variant="tonal" density="compact" class="mb-3" data-testid="phone-setup-local">{{ t('phoneSetup.localOnly') }}</v-alert>
          <ol class="text-body-2 pl-5">
            <li>{{ t('phoneSetup.step1') }}</li>
            <li>{{ t('phoneSetup.step2') }}</li>
            <li>{{ t('phoneSetup.step3') }}</li>
          </ol>
          <p class="text-caption text-medium-emphasis mt-3">{{ t('phoneSetup.noSecrets') }}</p>
        </template>
        <v-alert v-else-if="result" type="info" variant="tonal" density="compact" data-testid="phone-setup-problem">{{ t(`phoneSetup.problem.${result.problem}`) }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.done') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
