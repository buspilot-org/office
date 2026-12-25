<script setup lang="ts">
// Today, "Needs attention": recorded drives whose line someone should check
// (office#219), each with a link that opens it on its route's page. For
// owners and editors. The page says when to read again (`changed`).
import type { Database } from '~/types/database.types'
import type { RecordingRow } from '~/utils/routeRecording'
import { SOON_MS } from '~/utils/staffStream'

/** How many are listed: the page then does not say that nothing needs attention. */
const count = defineModel<number>('count', { default: 0 })
const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const text = useText()

const rows = shallowRef<RecordingRow[]>([])
let shownFor: string | null = null
const { error, refresh } = useOperatorLoader(async (operatorId, isStale) => {
  // Never another operator's, also when the read fails.
  if (shownFor !== operatorId) {
    rows.value = []
    shownFor = operatorId
  }
  const { data, error: err } = await supabase.from('route_recording').select(RECORDING_SELECT)
    .eq('operator_id', operatorId)
    .eq('status', 'review')
    .is('pattern.archived_at', null)
    .order('created_at', { ascending: false })
  if (isStale()) return
  if (err) throw err
  rows.value = data as unknown as RecordingRow[]
})
// A read that failed counts too: "nothing needs attention" is not known then.
watch([rows, error], () => {
  count.value = rows.value.length + (error.value ? 1 : 0)
}, { immediate: true })

// A burst of changes is read once.
let soon: ReturnType<typeof setTimeout> | undefined
function changed() {
  if (soon !== undefined) return
  soon = setTimeout(() => {
    soon = undefined
    void refresh()
  }, SOON_MS)
}
onBeforeUnmount(() => clearTimeout(soon))
defineExpose({ changed, refresh })

const nameOf = (r: RecordingRow) => [text(r.pattern?.route?.name), r.pattern?.name].filter(Boolean).join(' · ')
const linkOf = (r: RecordingRow) => ({ path: `/routes/${r.pattern?.route_id}`, query: { pattern: r.pattern_id, check: r.id } })
</script>

<template>
  <div>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-2" data-testid="lines-to-check-failed">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-alert v-for="r in rows" :key="r.id" type="info" variant="tonal" density="compact" icon="mdi-map-check-outline" class="mb-2" data-testid="line-to-check">
      {{ t('routeLine.ready', { name: nameOf(r) }) }}
      <NuxtLink :to="linkOf(r)" class="ms-1">{{ t('routeLine.check') }}</NuxtLink>
    </v-alert>
  </div>
</template>
