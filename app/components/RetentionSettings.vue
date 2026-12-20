<script setup lang="ts">
// How long the operator keeps its shift log and trip tracks (office#150,
// server#309). On the settings page, for owners; saved on its own, so the
// form above keeps its unsaved changes. The database deletes older records
// every day and checks the range again.
import type { Database } from '~/types/database.types'

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()

const shiftLog = ref('')
const tripTracks = ref('')
const loaded = ref<{ shiftLog: number, tripTracks: number } | null>(null)
const busy = ref(false)

async function load() {
  loaded.value = null
  const id = op.currentId.value
  if (!id) return
  const { data, error } = await supabase
    .from('operator')
    .select('shift_log_retention_days, trip_track_retention_days')
    .eq('id', id)
    .maybeSingle()
  if (error || !data || id !== op.currentId.value) return
  loaded.value = { shiftLog: data.shift_log_retention_days, tripTracks: data.trip_track_retention_days }
  shiftLog.value = String(data.shift_log_retention_days)
  tripTracks.value = String(data.trip_track_retention_days)
}
watch(() => op.currentId.value, load, { immediate: true })

const shiftLogDays = computed(() => retentionDays(shiftLog.value))
const tripTrackDays = computed(() => retentionDays(tripTracks.value))
const rangeRule = (v: string) => retentionDays(v) !== null || t('retention.range', { min: RETENTION_MIN_DAYS, max: RETENTION_MAX_DAYS })
const changed = computed(() => !!loaded.value
  && (shiftLogDays.value !== loaded.value.shiftLog || tripTrackDays.value !== loaded.value.tripTracks))
const valid = computed(() => shiftLogDays.value !== null && tripTrackDays.value !== null)

async function save() {
  const id = op.currentId.value
  if (!id || !valid.value || !changed.value) return
  busy.value = true
  const { data, error } = await supabase
    .from('operator')
    .update({ shift_log_retention_days: shiftLogDays.value!, trip_track_retention_days: tripTrackDays.value! })
    .eq('id', id)
    .select('id, slug, name, timezone, languages, branding, default_visibility, updated_at, shift_log_retention_days, trip_track_retention_days')
    .maybeSingle()
  busy.value = false
  if (error) return notify.error(error)
  if (!data) return notify.error(t('retention.failed'))
  loaded.value = { shiftLog: data.shift_log_retention_days, tripTracks: data.trip_track_retention_days }
  // Keeps the operator's updated_at current, so the form above can still save.
  const { shift_log_retention_days: _s, trip_track_retention_days: _t, ...row } = data
  op.updateOperator(row)
  notify.success(t('common.saved'))
}
</script>

<template>
  <v-card border flat class="mt-4" :title="t('retention.title')" data-testid="retention">
    <v-card-text>
      <p class="text-body-2 mb-4">{{ t('retention.text', { min: RETENTION_MIN_DAYS, max: RETENTION_MAX_DAYS }) }}</p>
      <template v-if="loaded">
        <v-text-field
          v-model="shiftLog"
          name="shift-log-days"
          type="number"
          inputmode="numeric"
          :min="RETENTION_MIN_DAYS"
          :max="RETENTION_MAX_DAYS"
          :label="t('retention.shiftLog')"
          :suffix="t('retention.days')"
          :hint="t('retention.shiftLogHint', { days: SHIFT_LOG_DEFAULT_DAYS })"
          persistent-hint
          :rules="[rangeRule]"
          style="max-width: 420px"
          class="mb-4"
        />
        <v-text-field
          v-model="tripTracks"
          name="trip-track-days"
          type="number"
          inputmode="numeric"
          :min="RETENTION_MIN_DAYS"
          :max="RETENTION_MAX_DAYS"
          :label="t('retention.tripTracks')"
          :suffix="t('retention.days')"
          :hint="t('retention.tripTracksHint', { days: TRIP_TRACK_DEFAULT_DAYS })"
          persistent-hint
          :rules="[rangeRule]"
          style="max-width: 420px"
        />
      </template>
      <v-progress-linear v-else indeterminate />
    </v-card-text>
    <v-card-actions>
      <v-spacer />
      <v-btn color="primary" variant="tonal" :loading="busy" :disabled="!valid || !changed" data-testid="retention-save" @click="save">
        {{ t('retention.save') }}
      </v-btn>
    </v-card-actions>
  </v-card>
</template>
