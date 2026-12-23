<script setup lang="ts">
// Sign-in with an email one-time code (Supabase Auth), or with a passkey that
// was added in the account menu before (office#12). No passwords.
// Staff get an account when invited. While self-service sign-up is open
// (signup_open(), office#126), a new person can create one here first: the
// sign-up-account function makes it, then the usual code signs them in, and
// /no-access asks for their operator.
import { FunctionsHttpError } from '@supabase/supabase-js'
import { passkeyProblem } from '~/utils/passkey'
import { accountOutcome, rememberReferralCode, SIGN_UP_ACTION } from '~/utils/signUp'

definePageMeta({ layout: 'blank', public: true })

const { t } = useI18n()
const supabase = useSupabaseClient()
const session = useSupabaseSession()
// The page that was asked for before signing in (office#175). It replaces the
// sign-in page in the history, so Back does not lead to it again.
const target = signInTarget(useRoute().query.next)
// A sign-up link with a referral code (office#166): the person is most likely
// new, so the page starts with creating an account while that is open.
const invited = rememberReferralCode(useRoute().query.ref)

const step = ref<'email' | 'code' | 'account'>('email')
const info = ref<string | null>(null)
const email = ref('')
const code = ref('')
const busy = ref(false)
const error = ref<string | null>(null)

const emailValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()))

// The captcha (office#70): only when the build has a site key.
const siteKey = useRuntimeConfig().public.turnstileSiteKey
const captcha = ref<{ reset: () => void } | null>(null)
const captchaToken = ref<string | null>(null)
const canSend = computed(() => emailValid.value && (!siteKey || !!captchaToken.value))

async function sendCode() {
  if (!canSend.value || busy.value || passkeyBusy.value) return
  busy.value = true
  error.value = null
  passkeyNote.value = null
  // A token works only once: take it now, so a second press (Enter while
  // busy) cannot send it again.
  const token = captchaToken.value ?? undefined
  captchaToken.value = null
  const { error: err } = await supabase.auth.signInWithOtp({
    email: email.value.trim(),
    options: { shouldCreateUser: false, captchaToken: token },
  })
  busy.value = false
  // Staying on this step: start a new check for the next request.
  if (err) captcha.value?.reset()
  // Supabase checks the captcha before it looks up the address, so this
  // message does not tell whether an account exists. Without a site key,
  // captcha is on for the project but this build has none: staff cannot fix
  // that themselves.
  if (isCaptchaError(err)) {
    error.value = t(siteKey ? 'auth.captchaFailed' : 'auth.captchaNotSetUp')
    return
  }
  // Do not tell whether an account exists: the same message either way,
  // except for rate limits and the captcha (above), which do not depend on
  // the address and which the user can act on.
  if (err && err.status === 429) {
    error.value = t('auth.rateLimited')
    return
  }
  info.value = null
  step.value = 'code'
}

// Passkeys (office#12). The captcha applies to them too.
const { on: passkeysOn } = usePasskeysOn()
const passkeyBusy = ref(false)
const passkeyNote = ref<string | null>(null)

async function usePasskey() {
  if (busy.value || passkeyBusy.value || (siteKey && !captchaToken.value)) return
  passkeyBusy.value = true
  error.value = null
  passkeyNote.value = null
  const token = captchaToken.value ?? undefined
  captchaToken.value = null
  let failure: unknown
  try {
    failure = (await supabase.auth.signInWithPasskey({ options: { captchaToken: token } })).error
  }
  catch (e) {
    failure = e
  }
  passkeyBusy.value = false
  // Signed in: the session watcher below opens Office.
  if (!failure) return
  captcha.value?.reset()
  const problem = passkeyProblem(failure)
  if (problem === 'captcha') error.value = t(siteKey ? 'passkey.captchaFailed' : 'auth.captchaNotSetUp')
  else if (problem === 'rateLimited') error.value = t('auth.rateLimited')
  // Nothing is wrong: the email code is right above.
  else passkeyNote.value = t(`passkey.signInProblems.${problem === 'unknown' || problem === 'wrongAddress' ? problem : problem === 'cancelled' ? 'cancelled' : 'failed'}`)
}

// Sign-up is offered only while it is open; any error hides it.
const signUpOpen = ref(false)
onMounted(async () => {
  try {
    const { data, error: err } = await supabase.rpc('signup_open')
    signUpOpen.value = !err && data === true
    if (signUpOpen.value && invited && !session.value && step.value === 'email' && !email.value) showAccount()
  }
  catch {
    signUpOpen.value = false
  }
})

function showAccount() {
  step.value = 'account'
  error.value = null
  info.value = null
  captchaToken.value = null
}

function backToSignIn() {
  step.value = 'email'
  error.value = null
  captchaToken.value = null
}

async function createAccount() {
  if (!canSend.value || busy.value) return
  busy.value = true
  error.value = null
  const token = captchaToken.value ?? ''
  captchaToken.value = null
  const { data, error: err } = await supabase.functions.invoke('sign-up-account', {
    body: { email: email.value.trim(), captcha_token: token },
  })
  let answer: Record<string, unknown> | null = data
  if (err instanceof FunctionsHttpError) {
    try {
      answer = await err.context.json()
    }
    catch {
      answer = null
    }
  }
  else if (err) {
    answer = null
  }
  busy.value = false
  const outcome = accountOutcome(answer)
  if (outcome === 'ok') {
    // The sign-in widget starts afresh (the sign-up widget's token is used).
    step.value = 'email'
    info.value = t('signUp.accountReady')
    return
  }
  captcha.value?.reset()
  error.value = t(`signUp.problems.${outcome}`)
}

async function verify() {
  const token = code.value.replace(/\s/g, '')
  if (!/^\d{6,10}$/.test(token)) return
  busy.value = true
  error.value = null
  const { error: err } = await supabase.auth.verifyOtp({ email: email.value.trim(), token, type: 'email' })
  busy.value = false
  if (err) {
    error.value = t('auth.invalidCode')
    return
  }
  await navigateTo(target, { replace: true })
}

watchEffect(() => {
  if (session.value && step.value === 'email') navigateTo(target, { replace: true })
})
</script>

<template>
  <v-container class="fill-height d-flex align-center justify-center">
    <v-card width="420" max-width="100%" class="pa-2" border flat>
      <v-card-item>
        <div class="d-flex align-center ga-2 mb-2">
          <img src="/favicon.svg" alt="" width="32" height="32">
          <span class="text-h5 brand-wordmark">Buspilot</span>
        </div>
        <v-card-title class="px-0">{{ step === 'account' ? t('signUp.accountTitle') : t('auth.title') }}</v-card-title>
        <v-card-subtitle class="px-0 text-wrap">
          {{ step === 'email' ? t('auth.emailHint') : step === 'account' ? t('signUp.accountHint') : t('auth.codeHint', { email }) }}
        </v-card-subtitle>
      </v-card-item>
      <v-card-text>
        <v-alert v-if="error" type="error" variant="tonal" class="mb-4" density="compact">{{ error }}</v-alert>
        <v-alert v-if="info && step === 'email'" type="success" variant="tonal" class="mb-4" density="compact" data-testid="account-ready">{{ info }}</v-alert>
        <v-form v-if="step === 'account'" @submit.prevent="createAccount">
          <v-text-field
            v-model="email"
            :label="t('auth.email')"
            type="email"
            autocomplete="email"
            autofocus
            name="email"
          />
          <TurnstileBox v-if="siteKey" ref="captcha" :site-key="siteKey" :action="SIGN_UP_ACTION" @token="captchaToken = $event" />
          <v-btn type="submit" color="primary" block :loading="busy" :disabled="!canSend" data-testid="create-account">
            {{ t('signUp.accountSubmit') }}
          </v-btn>
          <v-btn variant="text" block class="mt-2" :disabled="busy" @click="backToSignIn">{{ t('signUp.backToSignIn') }}</v-btn>
        </v-form>
        <v-form v-else-if="step === 'email'" @submit.prevent="sendCode">
          <v-text-field
            v-model="email"
            :label="t('auth.email')"
            type="email"
            autocomplete="email"
            autofocus
            name="email"
          />
          <TurnstileBox v-if="siteKey" ref="captcha" :site-key="siteKey" @token="captchaToken = $event" />
          <v-btn type="submit" color="primary" block :loading="busy" :disabled="!canSend || passkeyBusy">
            {{ t('auth.sendCode') }}
          </v-btn>
          <template v-if="passkeysOn">
            <div class="d-flex align-center ga-3 my-3 text-caption text-medium-emphasis">
              <v-divider /><span class="text-no-wrap">{{ t('passkey.or') }}</span><v-divider />
            </div>
            <v-btn
              variant="outlined"
              block
              prepend-icon="mdi-key-variant"
              :loading="passkeyBusy"
              :disabled="busy || (!!siteKey && !captchaToken)"
              data-testid="passkey-sign-in"
              @click="usePasskey"
            >
              {{ t('passkey.signIn') }}
            </v-btn>
            <v-alert v-if="passkeyNote" type="info" variant="tonal" density="compact" class="mt-3" data-testid="passkey-note">{{ passkeyNote }}</v-alert>
          </template>
          <div v-if="signUpOpen && !info" class="text-center mt-4 text-body-2">
            {{ t('signUp.newHere') }}
            <v-btn variant="text" color="primary" class="mt-1" data-testid="show-sign-up" :disabled="passkeyBusy" @click="showAccount">{{ t('signUp.createAccount') }}</v-btn>
          </div>
        </v-form>
        <v-form v-else @submit.prevent="verify">
          <v-text-field
            v-model="code"
            :label="t('auth.code')"
            inputmode="numeric"
            autocomplete="one-time-code"
            autofocus
            name="code"
          />
          <v-btn type="submit" color="primary" block :loading="busy">{{ t('auth.signIn') }}</v-btn>
          <v-btn variant="text" block class="mt-2" @click="step = 'email'; code = ''; error = null">{{ t('auth.otherEmail') }}</v-btn>
        </v-form>
      </v-card-text>
    </v-card>
  </v-container>
</template>
