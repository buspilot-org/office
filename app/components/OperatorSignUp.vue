<script setup lang="ts">
// Self-service sign-up (office#126, server#259): a signed-in person who is
// staff nowhere registers their operator and becomes its owner. Shown on
// /no-access only while signup_open() is true. The create-operator function
// checks everything again; its Turnstile widget has its own action.
import { FunctionsHttpError } from '@supabase/supabase-js'
import {
  CREATE_OPERATOR_ACTION,
  DEFAULT_TIME_ZONE,
  forgetReferralCode,
  OPERATOR_NAME_MAX,
  operatorNameProblem,
  operatorOutcome,
  referralCodeValid,
  rememberedReferralCode,
  SIGN_UP_LANGUAGES,
  type OperatorField,
  type SignUpLanguage,
  timeZones,
} from '~/utils/signUp'

const emit = defineEmits<{ created: [operatorId: string] }>()

const { t } = useI18n()
const supabase = useSupabaseClient()

const name = ref('')
const languages = ref<SignUpLanguage[]>(['ja'])
const timezone = ref(DEFAULT_TIME_ZONE)
// From the link the person came with, if any (office#166); they can change it.
const referral = ref(rememberedReferralCode())
const busy = ref(false)
const problem = ref<string | null>(null)
const fieldProblem = ref<{ field: OperatorField, text: string } | null>(null)

const zones = timeZones()
const siteKey = useRuntimeConfig().public.turnstileSiteKey
const captcha = ref<{ reset: () => void } | null>(null)
const captchaToken = ref<string | null>(null)

const nameRules = [(v: string) => {
  const p = operatorNameProblem(v)
  if (p === 'tooLong') return t('signUp.problems.nameTooLong', { max: OPERATOR_NAME_MAX })
  if (p === 'required') return t('signUp.problems.nameRequired')
  return true
}]
const referralRules = [(v: string) => referralCodeValid(v) || t('signUp.problems.referralCode')]

const valid = computed(() => operatorNameProblem(name.value) === null
  && languages.value.length > 0
  && !!timezone.value
  && referralCodeValid(referral.value))
const canSubmit = computed(() => valid.value && (!siteKey || !!captchaToken.value))

function fieldError(field: OperatorField): string | undefined {
  return fieldProblem.value?.field === field ? fieldProblem.value.text : undefined
}

const FIELD_TEXT: Record<OperatorField, string> = {
  name: 'signUp.problems.nameRequired',
  languages: 'signUp.problems.languagesRequired',
  timezone: 'signUp.problems.timezone',
  referral_code: 'signUp.problems.referralCode',
}

async function submit() {
  if (!canSubmit.value || busy.value) return
  busy.value = true
  problem.value = null
  fieldProblem.value = null
  const token = captchaToken.value ?? ''
  captchaToken.value = null
  // Languages in a fixed order, Japanese first.
  const chosen = SIGN_UP_LANGUAGES.filter(l => languages.value.includes(l))
  const { data, error } = await supabase.functions.invoke('create-operator', {
    body: {
      name: name.value.trim(),
      languages: chosen,
      timezone: timezone.value,
      referral_code: referral.value.trim() || null,
      captcha_token: token,
    },
  })
  let answer: Record<string, unknown> | null = data
  if (error instanceof FunctionsHttpError) {
    try {
      answer = await error.context.json()
    }
    catch {
      answer = null
    }
  }
  else if (error) {
    answer = null
  }
  busy.value = false
  const outcome = operatorOutcome(answer)
  if (outcome.kind === 'created') {
    forgetReferralCode()
    emit('created', outcome.operatorId)
    return
  }
  captcha.value?.reset()
  if (outcome.kind === 'invalid') {
    fieldProblem.value = { field: outcome.field, text: t(FIELD_TEXT[outcome.field]) }
    return
  }
  problem.value = t(`signUp.problems.${outcome.kind}`)
}
</script>

<template>
  <v-card max-width="520" width="100%" border flat class="pa-2 mx-auto" data-testid="operator-sign-up">
    <v-card-item>
      <v-card-title class="text-wrap">{{ t('signUp.operatorTitle') }}</v-card-title>
      <v-card-subtitle class="text-wrap">{{ t('signUp.operatorText') }}</v-card-subtitle>
    </v-card-item>
    <v-card-text>
      <v-alert v-if="problem" type="error" variant="tonal" density="compact" class="mb-4" role="alert">{{ problem }}</v-alert>
      <v-form @submit.prevent="submit">
        <v-text-field
          v-model="name"
          :label="t('signUp.operatorName')"
          :hint="t('signUp.operatorNameHint')"
          persistent-hint
          :rules="nameRules"
          :error-messages="fieldError('name')"
          :counter="OPERATOR_NAME_MAX"
          autofocus
          name="organization"
          autocomplete="organization"
          class="mb-2"
        />
        <div id="sign-up-languages" class="text-body-2 mt-2">{{ t('signUp.languages') }}</div>
        <div class="d-flex ga-4" role="group" aria-labelledby="sign-up-languages">
          <v-checkbox
            v-for="l in SIGN_UP_LANGUAGES"
            :key="l"
            v-model="languages"
            :value="l"
            :label="t(`languages.${l}`)"
            hide-details
            density="compact"
          />
        </div>
        <div v-if="languages.length === 0 || fieldError('languages')" class="text-caption text-error mb-2" aria-live="polite">
          {{ t('signUp.problems.languagesRequired') }}
        </div>
        <v-autocomplete
          v-model="timezone"
          :items="zones"
          :label="t('signUp.timeZone')"
          :error-messages="fieldError('timezone')"
          class="mt-2"
        />
        <v-text-field
          v-model="referral"
          :label="t('signUp.referralCode')"
          :hint="t('signUp.referralCodeHint')"
          persistent-hint
          :rules="referralRules"
          :error-messages="fieldError('referral_code')"
          maxlength="32"
          class="mb-4"
        />
        <TurnstileBox v-if="siteKey" ref="captcha" :site-key="siteKey" :action="CREATE_OPERATOR_ACTION" @token="captchaToken = $event" />
        <v-btn type="submit" color="primary" block :loading="busy" :disabled="!canSubmit" data-testid="create-operator">
          {{ t('signUp.submit') }}
        </v-btn>
      </v-form>
      <p class="text-body-2 text-medium-emphasis mt-4">{{ t('signUp.waitForInvite') }}</p>
    </v-card-text>
  </v-card>
</template>
