<script setup lang="ts">
// Delete a route pattern (office#53), but only one that nothing uses.
// Deleting a pattern takes its timetable trips and every run that names it
// (planned, running and past) with it (on delete cascade in the schema), so
// Office first asks what uses it:
// - timetable trips: removed on the Schedule page first;
// - runs (extra trips, or runs of a trip that moved to another pattern):
//   kept as a record, so the pattern stays;
// - a drive for its line that is planned or running (office#219): called off
//   first, or the crew would drive for nothing.
// Its stop list and the recordings of its line go with it (office#219); the
// stops themselves stay. When runs keep the pattern, staff can stop using it
// instead (archive, office#55, PatternArchive).
import type { Database } from '~/types/database.types'

const props = defineProps<{ pattern: { id: string, name: string, archived_at?: string | null }, disabled?: boolean }>()
const emit = defineEmits<{ deleted: [], archived: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const notify = useNotify()

const checking = ref(false)
const busy = ref(false)
const confirm = ref(false)
const blocked = ref(false)
const use = ref({ timetable: 0, runs: 0, drives: 0 })
const archived = computed(() => !!props.pattern.archived_at)
const inUse = (u: typeof use.value) => u.timetable > 0 || u.runs > 0 || u.drives > 0

/** What a delete would take with it or cannot do without. */
async function patternUse(id: string) {
  const count = { count: 'exact', head: true } as const
  const [trips, runs, drives] = await Promise.all([
    supabase.from('trip').select('id', count).eq('pattern_id', id),
    supabase.from('trip_instance').select('id', count).eq('pattern_id', id),
    // An archived pattern's page offers no way to call one off.
    archived.value ? 0 : openDrives(supabase, id),
  ])
  for (const r of [trips, runs]) if (r.error) throw r.error
  return { timetable: trips.count ?? 0, runs: runs.count ?? 0, drives }
}

async function ask() {
  checking.value = true
  try {
    use.value = await patternUse(props.pattern.id)
    if (inUse(use.value)) blocked.value = true
    else confirm.value = true
  }
  catch (err) {
    notify.error(err)
  }
  finally {
    checking.value = false
  }
}

async function remove() {
  busy.value = true
  try {
    // Asked again right before: a trip may have been added since.
    const now = await patternUse(props.pattern.id)
    if (inUse(now)) {
      use.value = now
      confirm.value = false
      blocked.value = true
      return
    }
    const { data, error } = await supabase.from('trip_pattern').delete().eq('id', props.pattern.id).select('id')
    if (error) throw error
    // Already gone (e.g. deleted in another tab): the page shows that on reload.
    confirm.value = false
    if (data.length === 0) notify.info(t('patterns.alreadyGone'))
    else notify.success(t('common.deleted'))
    emit('deleted')
  }
  catch (err) {
    notify.error(err)
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <v-btn variant="text" color="error" prepend-icon="mdi-delete" :loading="checking" :disabled="disabled" data-testid="pattern-delete" @click="ask">
    {{ t('patterns.delete') }}
  </v-btn>
  <ConfirmDialog
    v-model="confirm"
    :title="t('patterns.deleteTitle', { name: pattern.name })"
    :text="t('patterns.deleteText')"
    :confirm-label="t('common.delete')"
    :busy="busy"
    @confirm="remove"
  />
  <v-dialog v-model="blocked" max-width="480">
    <v-card :title="t('patterns.cannotDeleteTitle')" data-testid="pattern-in-use">
      <v-card-text>
        <!-- A timetable trip's runs are part of it: name them only when no trip is left. -->
        <p v-if="use.timetable > 0" class="mb-3">{{ t('patterns.usedByTimetable', { n: use.timetable }, use.timetable) }}</p>
        <p v-else-if="use.runs > 0" class="mb-3">{{ t('patterns.usedByRuns', { n: use.runs }, use.runs) }}</p>
        <p v-else class="mb-3">{{ t('patterns.usedByDrive') }}</p>
        <p v-if="use.timetable === 0 && use.runs > 0 && !archived" class="mt-3">{{ t('patterns.archiveInstead') }}</p>
      </v-card-text>
      <v-card-actions>
        <v-btn v-if="use.timetable > 0" variant="text" prepend-icon="mdi-timetable" :to="`/schedule?pattern=${pattern.id}`">{{ t('patterns.openSchedule') }}</v-btn>
        <PatternArchive v-else-if="use.runs > 0 && !archived" :pattern="pattern" variant="tonal" @archived="blocked = false; emit('archived')" />
        <v-spacer />
        <v-btn color="primary" variant="flat" @click="blocked = false">{{ t('common.close') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
