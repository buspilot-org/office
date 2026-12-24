<script setup lang="ts">
// The operator's shared phones (utils/sharedPhone.ts, server#390) on the
// Drivers page: name, registered when and by whom, last used, remove. Not
// shown while the server does not have them.
import type { Database } from '~/types/database.types'
import type { SharedPhone, SharedPhonesState } from '~/utils/sharedPhone'

const props = defineProps<{
  phones: readonly SharedPhone[]
  state: SharedPhonesState
  /** The name of someone on the staff; null when they have left, undefined while the staff list is not there. */
  personName: (userId: string) => string | null | undefined
}>()
const emit = defineEmits<{ changed: [] }>()

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()

const sorted = computed(() => sortSharedPhones(props.phones, locale.value))
const when = (iso: string) => formatDateTime(iso, op.timezone.value)
function registered(p: SharedPhone): string {
  const person = p.created_by ? props.personName(p.created_by) : null
  if (person === undefined) return t('sharedPhones.registeredOn', { date: when(p.created_at) })
  return t('sharedPhones.registeredBy', { date: when(p.created_at), person: person ?? t('sharedPhones.formerStaff') })
}

const removeDialog = ref(false)
const removing = ref<SharedPhone | null>(null)
const busy = ref(false)
function askRemove(p: SharedPhone) {
  removing.value = p
  removeDialog.value = true
}
async function remove() {
  const p = removing.value
  if (!p || busy.value) return
  busy.value = true
  const { error } = await supabase.rpc('remove_shared_phone', { p_id: p.id })
  busy.value = false
  removeDialog.value = false
  if (error) notify.problem(t('sharedPhones.removeFailed'))
  else notify.success(t('sharedPhones.removed', { name: p.name }))
  // Also after a refusal: someone else may have removed it already.
  emit('changed')
}
</script>

<template>
  <section v-if="state === 'ready' || state === 'failed'" data-testid="shared-phones">
    <h2 class="text-h6 mt-8 mb-1">{{ t('sharedPhones.title') }}</h2>
    <p class="text-body-2 text-medium-emphasis mb-3">{{ t('sharedPhones.text') }}</p>
    <v-alert v-if="state === 'failed'" type="error" variant="tonal" density="compact" data-testid="shared-phones-failed">{{ t('sharedPhones.loadFailed') }}</v-alert>
    <v-card v-else-if="sorted.length > 0" border flat>
      <v-list lines="two" data-testid="shared-phones-list">
        <template v-for="(p, i) in sorted" :key="p.id">
          <v-divider v-if="i > 0" />
          <v-list-item data-testid="shared-phone-row" :data-phone-id="p.id">
            <template #prepend>
              <v-avatar color="secondary" variant="tonal"><v-icon icon="mdi-cellphone" /></v-avatar>
            </template>
            <v-list-item-title class="font-weight-bold text-wrap">{{ p.name }}</v-list-item-title>
            <div class="text-body-2 text-medium-emphasis">{{ registered(p) }}</div>
            <!-- Only staff cards count as use; without one there is nothing to say yet. -->
            <div v-if="p.last_used_at" class="text-body-2 text-medium-emphasis" data-testid="shared-phone-last-used">{{ t('sharedPhones.lastUsed', { date: when(p.last_used_at) }) }}</div>
            <template #append>
              <v-btn size="small" variant="text" color="error" :aria-label="t('sharedPhones.removeFor', { name: p.name })" data-testid="shared-phone-remove" @click="askRemove(p)">{{ t('sharedPhones.remove') }}</v-btn>
            </template>
          </v-list-item>
        </template>
      </v-list>
    </v-card>
    <p v-else class="text-body-2" data-testid="shared-phones-empty">{{ t('sharedPhones.empty') }}</p>

    <ConfirmDialog
      v-model="removeDialog"
      :title="t('sharedPhones.removeTitle', { name: removing?.name ?? '' })"
      :text="t('sharedPhones.removeText')"
      :confirm-label="t('sharedPhones.remove')"
      :busy="busy"
      @confirm="remove"
    />
  </section>
</template>
