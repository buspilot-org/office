<script setup lang="ts">
// How long before a planned shift the crew get a reminder on their phone, and
// the quiet hours for it and for changes of the plan (office#211,
// server#467). On the settings page, for owners. As with RetentionSettings,
// it is saved on its own, only if nobody changed the operator since it was
// loaded; otherwise it reloads and emits `reloaded`, so the page refills the
// form too.
import type { Database } from '~/types/database.types'

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const user = useSupabaseUser()
const notify = useNotify()
const emit = defineEmits<{ reloaded: [] }>()

// 0 = no reminder.
const reminder = ref(0)
const quiet = ref(false)
const from = ref<string>(CREW_QUIET_DEFAULT.from)
const to = ref<string>(CREW_QUIET_DEFAULT.to)
const loaded = ref<string | null>(null)
// The operator's version (updated_at) the values above belong to.
let version: string | undefined
const checking = ref(false)
const busy = ref(false)
const loadFailed = ref(false)

const values = computed(() => ({
  crew_reminder_minutes: reminder.value || null,
  crew_quiet_from: quiet.value ? from.value : null,
  crew_quiet_to: quiet.value ? to.value : null,
}))
const valid = computed(() => !quiet.value || quietHoursValid(from.value, to.value))
const changed = computed(() => loaded.value !== null && JSON.stringify(values.value) !== loaded.value)

const reminders = computed(() => [
  ...CREW_REMINDER_MINUTES.map(n => ({ value: n as number, title: t('crewPush.minutesBefore', { n }) })),
  { value: 0, title: t('crewPush.noReminder') },
])

let reads = 0

/** `check`: keeps what is being edited, unless somebody changed the values. */
async function load(check = false) {
  if (!check) loaded.value = null
  loadFailed.value = false
  const id = op.currentId.value
  version = op.operator.value?.updated_at
  const read = ++reads
  checking.value = false
  if (!id) return
  checking.value = true
  const { data, error } = await supabase
    .from('operator')
    .select('crew_reminder_minutes, crew_quiet_from, crew_quiet_to')
    .eq('id', id)
    .maybeSingle()
  if (read !== reads) return
  checking.value = false
  if (error || !data) {
    loaded.value = null
    loadFailed.value = true
    return
  }
  const now = JSON.stringify({
    crew_reminder_minutes: data.crew_reminder_minutes,
    crew_quiet_from: data.crew_quiet_from?.slice(0, 5) ?? null,
    crew_quiet_to: data.crew_quiet_to?.slice(0, 5) ?? null,
  })
  if (check && loaded.value === now) return
  reminder.value = data.crew_reminder_minutes ?? 0
  quiet.value = data.crew_quiet_from !== null
  // The database gives seconds: 21:00:00.
  from.value = data.crew_quiet_from?.slice(0, 5) ?? CREW_QUIET_DEFAULT.from
  to.value = data.crew_quiet_to?.slice(0, 5) ?? CREW_QUIET_DEFAULT.to
  loaded.value = now
}
watch(() => op.currentId.value, () => load(), { immediate: true })
// Another card or the form above has a newer version of the operator, maybe
// with somebody else's values for these settings: never save over them.
watch(() => op.operator.value?.updated_at, (v) => {
  if (v !== version && loaded.value !== null) void load(true)
})

async function save() {
  const o = op.operator.value
  if (!o || busy.value || checking.value || !valid.value || !changed.value) return
  const saving = values.value
  busy.value = true
  const { data, error } = await supabase
    .from('operator')
    .update(saving)
    .eq('id', o.id)
    .eq('updated_at', o.updated_at)
    .select('id, slug, name, timezone, languages, branding, default_visibility, updated_at')
    .maybeSingle()
  busy.value = false
  const here = o.id === op.currentId.value
  if (data) {
    if (here) {
      loaded.value = JSON.stringify(saving)
      version = data.updated_at
    }
    op.updateOperator(data)
  }
  if (!here) return
  if (error) return notify.error(error)
  if (!data) {
    // Changed elsewhere since this page loaded: reload everything.
    notify.error(t('settings.conflict'))
    const userId = user.value?.sub
    if (userId) await op.load(userId, true)
    emit('reloaded')
    return load()
  }
  notify.success(t('common.saved'))
}
</script>

<template>
  <v-card border flat class="mt-4" :title="t('crewPush.title')" data-testid="crew-push">
    <v-card-text>
      <p class="text-body-2 mb-4">{{ t('crewPush.text') }}</p>
      <template v-if="loaded !== null">
        <v-select
          v-model="reminder"
          :items="reminders"
          :label="t('crewPush.reminder')"
          :disabled="busy"
          hide-details
          style="max-width: 420px"
          data-testid="crew-push-reminder"
        />
        <v-switch
          v-model="quiet"
          :label="t('crewPush.quiet')"
          :hint="t('crewPush.quietHint')"
          persistent-hint
          color="primary"
          :disabled="busy"
          class="mt-2"
          data-testid="crew-push-quiet"
        />
        <div v-if="quiet" class="d-flex flex-wrap ga-4 mt-4">
          <v-text-field v-model="from" name="crew-quiet-from" type="time" :label="t('crewPush.from')" :disabled="busy" hide-details style="max-width: 200px" />
          <v-text-field v-model="to" name="crew-quiet-to" type="time" :label="t('crewPush.to')" :disabled="busy" hide-details style="max-width: 200px" />
        </div>
        <p v-if="!valid" class="text-body-2 text-error mt-2" role="alert" data-testid="crew-push-invalid">{{ t('crewPush.invalid') }}</p>
      </template>
      <v-alert v-else-if="loadFailed" type="error" variant="tonal" density="compact" data-testid="crew-push-failed">{{ t('crewMessageSettings.loadFailed') }}</v-alert>
      <v-progress-linear v-else indeterminate :aria-label="t('retention.loading')" />
    </v-card-text>
    <v-card-actions>
      <v-spacer />
      <v-btn color="primary" variant="tonal" :loading="busy" :disabled="checking || !valid || !changed" data-testid="crew-push-save" @click="save">{{ t('crewPush.save') }}</v-btn>
    </v-card-actions>
  </v-card>
</template>
