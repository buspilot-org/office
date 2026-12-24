<script setup lang="ts">
// What happened with one driver's card, or with all cards and shared phones
// of the operator (public.staff_card_log, server#391), newest first.
import type { Database } from '~/types/database.types'
import type { StaffCardEvent } from '~/utils/staffCard'

const props = defineProps<{ operatorId: string, userId?: string | null, nameOf: (userId: string) => string }>()
const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()

const events = shallowRef<StaffCardEvent[]>([])
const state = ref<'loading' | 'ready' | 'failed'>('loading')
const more = ref(false)
let active = true
onBeforeUnmount(() => { active = false })

async function load() {
  state.value = 'loading'
  const { data, error } = await supabase.rpc('staff_card_log', {
    p_operator_id: props.operatorId,
    p_user_id: props.userId ?? undefined,
    p_before: events.value.at(-1)?.id,
    p_limit: CARD_LOG_PAGE,
  })
  if (!active) return
  if (error) {
    state.value = 'failed'
    return
  }
  const rows = (data ?? []) as StaffCardEvent[]
  events.value = [...events.value, ...rows]
  more.value = rows.length === CARD_LOG_PAGE
  state.value = 'ready'
}
void load()

function by(e: StaffCardEvent): string | null {
  if (e.by_support) return t('staffCards.bySupport')
  const person = e.by_name ?? (e.by_user_id ? props.nameOf(e.by_user_id) : null)
  return person ? t('staffCards.by', { person }) : null
}
const details = (e: StaffCardEvent) => [
  formatDateTime(e.at, op.timezone.value),
  !props.userId && e.user_id ? props.nameOf(e.user_id) : null,
  e.card_number ? t('staffCards.card', { number: e.card_number }) : null,
  e.phone_name,
  by(e),
].filter(Boolean).join(' · ')
</script>

<template>
  <div data-testid="staff-card-log">
    <p v-if="state === 'ready' && events.length === 0" class="text-body-2 text-medium-emphasis">{{ t('staffCards.logEmpty') }}</p>
    <ul v-if="events.length > 0" class="log">
      <li v-for="e in events" :key="e.id" class="log__row" data-testid="staff-card-event" :data-kind="e.kind">
        <div class="text-body-2">{{ t(`staffCards.events.${cardEventKey(e)}`) }}</div>
        <div class="text-caption text-medium-emphasis">{{ details(e) }}</div>
      </li>
    </ul>
    <v-alert v-if="state === 'failed'" type="error" variant="tonal" density="compact" data-testid="staff-card-log-failed">
      {{ t('staffCards.logFailed') }}
      <template #append><v-btn size="small" variant="text" @click="load">{{ t('common.refresh') }}</v-btn></template>
    </v-alert>
    <v-progress-linear v-else-if="state === 'loading'" indeterminate />
    <v-btn v-else-if="more" size="small" variant="text" data-testid="staff-card-log-more" @click="load">{{ t('staffCards.logMore') }}</v-btn>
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
