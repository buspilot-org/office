<script setup lang="ts">
// A new API key, shown once (office#208): the server keeps only its hash.
// Plain text on the page, never a form field: browsers keep what is in
// fields when a tab is restored. It is not logged, stored or put in a URL.
const props = defineProps<{
  secret: string
  /** Address of the public API; empty: it is not open yet. */
  apiUrl: string
}>()
const copied = defineModel<boolean>('copied', { required: true })
const { t } = useI18n()
const notify = useNotify()

async function copy() {
  try {
    await navigator.clipboard.writeText(props.secret)
    copied.value = true
    notify.success(t('apiKeys.secret.copied'))
  }
  catch {
    notify.problem(t('apiKeys.secret.copyFailed'))
  }
}
</script>

<template>
  <div>
    <v-alert type="warning" variant="tonal" density="compact" class="mb-4">{{ t('apiKeys.secret.once') }}</v-alert>
    <div class="secret pa-3 border rounded mb-3" data-testid="api-key-secret">{{ secret }}</div>
    <v-btn color="primary" :variant="copied ? 'tonal' : 'flat'" :prepend-icon="copied ? 'mdi-check' : 'mdi-content-copy'" data-testid="api-key-copy" @click="copy">{{ t('apiKeys.secret.copy') }}</v-btn>
    <p class="text-body-2 mt-4">{{ t('apiKeys.secret.care') }}</p>
    <p v-if="apiUrl" class="text-body-2 mt-2">{{ t('apiKeys.address') }} <span class="text-break font-weight-medium">{{ apiUrl }}</span></p>
  </div>
</template>

<style scoped>
.secret {
  font-family: ui-monospace, monospace;
  overflow-wrap: anywhere;
  user-select: all;
}
</style>
