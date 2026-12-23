<script setup lang="ts">
// A bar above the page once a newer Office build is deployed (office#80,
// plugins/new-version.client.ts). It stays until the person reloads:
// Office never reloads by itself, so nothing typed into a form is lost.
const { t } = useI18n()
const available = useNewVersion()
// Offline, a reload would end on the browser's own error page (office#11).
const offline = useOffline()

function reload() {
  reloadNuxtApp({ force: true })
}
</script>

<template>
  <!-- Always there, so screen readers announce the bar when it appears. -->
  <div role="status">
    <v-system-bar
      v-if="available"
      color="primary-tint"
      height="44"
      class="justify-center ga-2 ga-sm-3 px-2 px-sm-3"
      data-testid="new-version-bar"
    >
      <v-icon icon="mdi-update" class="d-none d-sm-inline-flex" />
      <span class="text-body-2">{{ t('newVersion.text') }}</span>
      <span class="text-body-2 d-none d-md-inline">{{ t('newVersion.hint') }}</span>
      <v-btn size="small" variant="flat" color="primary" :disabled="offline" data-testid="new-version-reload" @click="reload">
        {{ t('newVersion.reload') }}
      </v-btn>
    </v-system-bar>
  </div>
</template>
