<script setup lang="ts">
// One key of the public API on the "Connect other systems" page (office#208).
import type { ApiKey } from '~/utils/apiKeys'

const props = defineProps<{
  apiKey: ApiKey
  routes: readonly { id: string, name: unknown }[]
  /** The plan includes the public API; without it keys are refused. */
  allowed: boolean
  now: Date
}>()
const emit = defineEmits<{ change: [], replace: [], end: [], log: [] }>()
const { t } = useI18n()
const op = useOperator()
const text = useText()

const k = computed(() => props.apiKey)
const day = (iso: string) => dateInTimeZone(new Date(iso), op.timezone.value)
const soon = computed(() => endsSoon(k.value, props.now))
const works = computed(() => keyWorks(k.value))
const chip = computed(() => {
  if (!works.value) return { tone: 'unknown' as const, label: t(`apiKeys.states.${k.value.state === 'expired' ? 'expired' : 'ended'}`) }
  if (!props.allowed) return { tone: 'delayed' as const, label: t('apiKeys.states.noPlan') }
  if (k.value.state === 'replaced') return { tone: 'delayed' as const, label: t('apiKeys.states.replaced') }
  return soon.value ? { tone: 'delayed' as const, label: t('apiKeys.states.soon') } : { tone: 'on-time' as const, label: t('apiKeys.states.active') }
})
const routeText = computed(() => {
  if (k.value.all_routes) return t('apiKeys.allRoutes')
  if (k.value.route_ids.length === 0) return t('apiKeys.noRoutesLeft')
  return k.value.route_ids.map(id => text(props.routes.find(r => r.id === id)?.name) || t('apiKeys.unnamedRoute')).join(t('apiKeys.comma'))
})
const end = computed(() => {
  if (k.value.ended_at) return formatDateTime(k.value.ended_at, op.timezone.value)
  if (!k.value.expires_at) return t('apiKeys.endNone')
  return k.value.state === 'replaced' ? formatDateTime(k.value.expires_at, op.timezone.value) : day(k.value.expires_at)
})
const made = computed(() => [day(k.value.created_at), k.value.created_by_name ? t('apiKeys.by', { person: k.value.created_by_name }) : null].filter(Boolean).join(' · '))
</script>

<template>
  <v-card border flat class="mb-3" data-testid="api-key" :data-state="k.state">
    <v-card-text>
      <div class="d-flex flex-wrap align-center ga-2 mb-2">
        <h2 class="text-subtitle-1 font-weight-bold text-break">{{ k.name }}</h2>
        <StatusChip :tone="chip.tone">{{ chip.label }}</StatusChip>
      </div>
      <dl class="facts text-body-2">
        <dt>{{ t('apiKeys.can') }}</dt>
        <dd><div v-for="p in k.permissions" :key="p">{{ (API_PERMISSIONS as readonly string[]).includes(p) ? t(`apiKeys.permissions.${permissionKey(p)}`) : p }}</div></dd>
        <dt>{{ t('apiKeys.routes') }}</dt>
        <dd data-testid="api-key-covers">{{ routeText }}</dd>
        <dt>{{ t('apiKeys.lastUsed') }}</dt>
        <dd class="tabular">{{ k.last_used_on ?? t('apiKeys.neverUsed') }}</dd>
        <dt>{{ t(k.ended_at ? 'apiKeys.endedAt' : 'apiKeys.end') }}</dt>
        <dd class="tabular" data-testid="api-key-until">{{ end }}</dd>
        <dt>{{ t('apiKeys.madeAt') }}</dt>
        <dd class="tabular">{{ made }}</dd>
        <dt>{{ t('apiKeys.prefix') }}</dt>
        <dd>{{ k.prefix }}</dd>
      </dl>
    </v-card-text>
    <v-card-actions class="flex-wrap">
      <v-btn v-if="k.state === 'active'" size="small" variant="text" data-testid="api-key-change" @click="emit('change')">{{ t('apiKeys.change.button') }}</v-btn>
      <v-btn v-if="k.state === 'active' && allowed" size="small" variant="text" data-testid="api-key-replace" @click="emit('replace')">{{ t('apiKeys.replace.button') }}</v-btn>
      <v-btn size="small" variant="text" data-testid="api-key-show-log" @click="emit('log')">{{ t('apiKeys.log.button') }}</v-btn>
      <v-btn v-if="works" size="small" variant="text" color="error" data-testid="api-key-end-now" @click="emit('end')">{{ t('apiKeys.endNow.button') }}</v-btn>
    </v-card-actions>
  </v-card>
</template>

<style scoped>
.facts {
  display: grid;
  grid-template-columns: minmax(7em, max-content) 1fr;
  gap: 4px 16px;
}
.facts dt {
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
