<script setup lang="ts">
// What one API key did and what owners did with it, or all keys together
// (api_key_log, server#451, one year), newest first. Notices are named by
// their title while they exist; the log itself holds no contents.
import type { Database } from '~/types/database.types'
import type { ApiKeyEvent } from '~/utils/apiKeys'

const props = defineProps<{ operatorId: string, keyId?: string | null }>()
const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()

const events = shallowRef<ApiKeyEvent[]>([])
const titles = shallowRef<ReadonlyMap<string, unknown>>(new Map())
const state = ref<'loading' | 'ready' | 'failed'>('loading')
const more = ref(false)
let active = true
onBeforeUnmount(() => { active = false })

async function load() {
  state.value = 'loading'
  const { data, error } = await supabase.rpc('api_key_log', {
    p_operator_id: props.operatorId,
    p_key_id: props.keyId ?? undefined,
    p_before: events.value.at(-1)?.id,
    p_limit: API_LOG_PAGE,
  })
  if (!active) return
  if (error) {
    state.value = 'failed'
    return
  }
  const rows = data ?? []
  events.value = [...events.value, ...rows]
  more.value = rows.length === API_LOG_PAGE
  state.value = 'ready'
  const ids = [...new Set(rows.flatMap(e => (e.notice_id && !titles.value.has(e.notice_id) ? [e.notice_id] : [])))]
  if (ids.length === 0) return
  // Best effort: without it the entries just have no title.
  const posts = await supabase.from('post').select('id, title').eq('operator_id', props.operatorId).in('id', ids)
  if (active && !posts.error) titles.value = new Map([...titles.value, ...(posts.data ?? []).map(p => [p.id, p.title] as const)])
}
void load()

const changed = (e: ApiKeyEvent) => API_CHANGES.filter(c => e.changes?.includes(c)).map(c => t(`apiKeys.changes.${c}`)).join(t('apiKeys.comma'))
const details = (e: ApiKeyEvent) => [
  formatDateTime(e.at, op.timezone.value),
  props.keyId ? null : e.key_name,
  changed(e),
  e.notice_id ? text(titles.value.get(e.notice_id)) : null,
  e.by_name ? t('apiKeys.by', { person: e.by_name }) : null,
].filter(Boolean).join(' · ')
</script>

<template>
  <div data-testid="api-key-log">
    <p v-if="state === 'ready' && events.length === 0" class="text-body-2 text-medium-emphasis">{{ t('apiKeys.log.empty') }}</p>
    <ul v-if="events.length > 0" class="log">
      <li v-for="e in events" :key="e.id" class="log__row" data-testid="api-key-event" :data-kind="e.kind">
        <div class="text-body-2">{{ t(`apiKeys.events.${apiEventKey(e.kind)}`) }}</div>
        <div class="text-caption text-medium-emphasis">{{ details(e) }}</div>
      </li>
    </ul>
    <v-alert v-if="state === 'failed'" type="error" variant="tonal" density="compact" data-testid="api-key-log-failed">
      {{ t('apiKeys.log.failed') }}
      <template #append><v-btn size="small" variant="text" @click="load">{{ t('common.refresh') }}</v-btn></template>
    </v-alert>
    <v-progress-linear v-else-if="state === 'loading'" indeterminate />
    <v-btn v-else-if="more" size="small" variant="text" data-testid="api-key-log-more" @click="load">{{ t('apiKeys.log.more') }}</v-btn>
  </div>
</template>

<style scoped>
.log {
  padding: 0;
  margin: 0;
  list-style: none;
}
.log__row {
  padding: 6px 0;
  overflow-wrap: anywhere;
}
.log__row + .log__row {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
</style>
