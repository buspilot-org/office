<script setup lang="ts">
// The photos of one answer in the shift log (server#32): small pictures that
// open large, and a calm word for one that is not here (yet).
import type { useChecklistPhotos } from '~/composables/useChecklistPhotos'

const props = defineProps<{
  ids: readonly string[]
  /** The question, for the pictures' descriptions. */
  label: string
  source: ReturnType<typeof useChecklistPhotos>
}>()

const { t } = useI18n()
const status = computed(() => props.source.status.value)
const list = computed(() => props.ids.map((id, i) => ({ id, name: t('checks.photoOf', { n: i + 1, question: props.label }), ...props.source.photo(id) })))

// A picture the browser could not load, until the photos are read again.
const broken = ref<string[]>([])
watch(status, (s) => {
  if (s === 'loading') broken.value = []
})
const shown = (p: { id: string, url: string | null }) => !!p.url && !broken.value.includes(p.id)
const someFailed = computed(() => list.value.some(p => p.state === 'here' && !shown(p)))

const open = ref(false)
let latest = 0
const large = ref<{ name: string, url: string | null, failed: boolean }>({ name: '', url: null, failed: false })
async function show(id: string, name: string) {
  const mine = ++latest
  large.value = { name, url: null, failed: false }
  open.value = true
  const url = await props.source.link(id)
  // Another photo was opened meanwhile.
  if (mine !== latest) return
  large.value = { name, url, failed: !url }
}
</script>

<template>
  <div class="d-flex flex-wrap justify-end align-center ga-2 py-1" data-testid="answer-photos">
    <v-progress-circular v-if="status === 'idle' || status === 'loading'" indeterminate size="20" width="2" :aria-label="t('checks.photosLoading')" />
    <span v-else-if="status === 'notAllowed'" class="text-medium-emphasis">{{ t('checks.photosNotAllowed') }}</span>
    <template v-for="p in status === 'ready' ? list : []" :key="p.id">
      <button v-if="p.state === 'here' && shown(p)" type="button" class="photo" data-testid="answer-photo" @click="show(p.id, p.name)">
        <img :src="p.url!" :alt="p.name" width="96" height="96" @error="broken = [...broken, p.id]">
      </button>
      <span v-else-if="p.state !== 'here'" class="text-medium-emphasis" :data-state="p.state" data-testid="answer-photo-note">
        {{ p.state === 'waiting' ? t('checks.photoWaiting') : p.state === 'deleted' ? t('checks.photoDeleted') : t('checks.photoMissing') }}
      </span>
    </template>
    <template v-if="status === 'failed' || (status === 'ready' && someFailed)">
      <span>{{ t('checks.photosFailed') }}</span>
      <v-btn size="small" variant="text" data-testid="photos-again" @click="source.load()">{{ t('checks.photosAgain') }}</v-btn>
    </template>

    <v-dialog v-model="open" max-width="1000">
      <v-card :title="large.name" data-testid="photo-dialog">
        <v-card-text class="text-center">
          <img v-if="large.url" :src="large.url" :alt="large.name" class="large" @error="large = { ...large, url: null, failed: true }">
          <span v-else-if="large.failed">{{ t('checks.photosFailed') }}</span>
          <v-progress-circular v-else indeterminate :aria-label="t('checks.photosLoading')" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="open = false">{{ t('common.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.photo {
  line-height: 0;
  border-radius: 8px;
  cursor: zoom-in;
}
.photo img {
  object-fit: cover;
  border-radius: 8px;
}
.large {
  max-width: 100%;
  max-height: 75vh;
}
</style>
