<script setup lang="ts">
// The Turnstile check on the sign-in page (office#70), in Managed mode: most
// people see only a short "checking" line; Cloudflare asks for a click only
// when it is unsure. Emits the token, or null when there is none (expired,
// failed, reset). A token works once and for 5 minutes, so the page resets
// the box after each request.
import { useTheme } from 'vuetify'
import { loadTurnstile } from '~/utils/turnstile'

// action: the widget's action, which the server checks (sign-up forms,
// server#307); none on the sign-in page, which Supabase Auth checks.
const props = defineProps<{ siteKey: string, action?: string }>()
const emit = defineEmits<{ token: [token: string | null] }>()

const { t, locale } = useI18n()
const theme = useTheme()
const box = ref<HTMLElement | null>(null)
const failed = ref(false)
let widgetId: string | undefined
let unmounted = false

onMounted(async () => {
  try {
    const turnstile = await loadTurnstile()
    if (unmounted || !box.value) return
    widgetId = turnstile.render(box.value, {
      'sitekey': props.siteKey,
      'callback': (token) => {
        failed.value = false
        emit('token', token)
      },
      'expired-callback': () => emit('token', null),
      // Cloudflare retries on its own; until then, say what to do in plain
      // words rather than leave only Cloudflare's error code.
      'error-callback': () => {
        failed.value = true
        emit('token', null)
      },
      'theme': theme.global.current.value.dark ? 'dark' : 'light',
      'language': locale.value,
      'size': 'flexible',
      // The form is never posted; the page passes the token itself.
      'response-field': false,
      ...(props.action ? { action: props.action } : {}),
    })
  }
  catch {
    failed.value = true
  }
})

onBeforeUnmount(() => {
  unmounted = true
  if (widgetId) window.turnstile?.remove(widgetId)
})

/** Drops the used token and starts a new check. */
function reset() {
  emit('token', null)
  if (widgetId) window.turnstile?.reset(widgetId)
}

defineExpose({ reset })
</script>

<template>
  <div class="mb-4">
    <div ref="box" data-testid="turnstile" />
    <v-alert v-if="failed" type="warning" variant="tonal" density="compact">
      {{ t('auth.captchaNotLoaded') }}
    </v-alert>
  </div>
</template>
