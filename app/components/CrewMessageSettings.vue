<script setup lang="ts">
// Whether the crew may tell a trip's riders about a delay (office#201,
// operator.crew_rider_messages). On the settings page, for owners; saved at
// once, on its own. As with RetentionSettings, it saves only if nobody
// changed the operator since it was loaded; otherwise it reloads and emits
// `reloaded`, so the page refills the form too.
import type { Database } from '~/types/database.types'

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const user = useSupabaseUser()
const notify = useNotify()
const emit = defineEmits<{ reloaded: [] }>()

const allowed = ref<boolean | null>(null)
const busy = ref(false)
const loadFailed = ref(false)

async function load() {
  allowed.value = null
  loadFailed.value = false
  const id = op.currentId.value
  if (!id) return
  const { data, error } = await supabase.from('operator').select('crew_rider_messages').eq('id', id).maybeSingle()
  if (id !== op.currentId.value) return
  if (error || !data) loadFailed.value = true
  else allowed.value = data.crew_rider_messages
}
watch(() => op.currentId.value, load, { immediate: true })

async function save(value: boolean | null) {
  const o = op.operator.value
  if (!o || busy.value || value === null) return
  const before = allowed.value
  // Shown at once; put back when the save fails.
  allowed.value = value
  busy.value = true
  const { data, error } = await supabase
    .from('operator')
    .update({ crew_rider_messages: value })
    .eq('id', o.id)
    .eq('updated_at', o.updated_at)
    .select('id, slug, name, timezone, languages, branding, default_visibility, updated_at')
    .maybeSingle()
  busy.value = false
  if (o.id !== op.currentId.value) return
  if (error) {
    allowed.value = before
    return notify.error(error)
  }
  if (!data) {
    notify.error(t('settings.conflict'))
    const userId = user.value?.sub
    if (userId) await op.load(userId, true)
    emit('reloaded')
    return load()
  }
  op.updateOperator(data)
  notify.success(t('common.saved'))
}
</script>

<template>
  <v-card border flat class="mt-4" :title="t('crewMessageSettings.title')" data-testid="crew-message-settings">
    <v-card-text>
      <v-switch
        v-if="allowed !== null"
        :model-value="allowed"
        :label="t('crewMessageSettings.allow')"
        :hint="t('crewMessageSettings.hint')"
        persistent-hint
        color="primary"
        :loading="busy"
        :disabled="busy"
        data-testid="crew-rider-messages"
        @update:model-value="save"
      />
      <v-alert v-else-if="loadFailed" type="error" variant="tonal" density="compact" data-testid="crew-rider-messages-failed">{{ t('crewMessageSettings.loadFailed') }}</v-alert>
      <v-progress-linear v-else indeterminate :aria-label="t('retention.loading')" />
    </v-card-text>
  </v-card>
</template>
