<script setup lang="ts">
// A calm bar above the page while the browser has no internet connection
// (office#11). It goes away by itself: the pages read again once the
// connection is back (onBackOnline). Nothing typed into a form is lost.
const { t } = useI18n()

/** Short drops (switching from Wi-Fi to cable) do not show the bar. */
const SHOW_AFTER_MS = 2_000

const offline = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
function update() {
  clearTimeout(timer)
  if (isOnline()) offline.value = false
  else timer = setTimeout(() => { offline.value = true }, SHOW_AFTER_MS)
}
onMounted(() => {
  update()
  window.addEventListener('online', update)
  window.addEventListener('offline', update)
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  window.removeEventListener('online', update)
  window.removeEventListener('offline', update)
})
</script>

<template>
  <!-- Always there, so screen readers announce the bar when it appears. -->
  <div role="status">
    <v-system-bar v-if="offline" color="primary-tint" height="44" class="justify-center ga-2 px-2 px-sm-3" data-testid="offline-bar">
      <v-icon icon="mdi-wifi-off" class="d-none d-sm-inline-flex" />
      <span class="text-body-2">{{ t('offline.text') }}</span>
      <span class="text-body-2 d-none d-sm-inline">{{ t('offline.hint') }}</span>
    </v-system-bar>
  </div>
</template>
