<script setup lang="ts">
// On the schedule page (office#217): new timetables that are being prepared
// or wait for their first day. Nothing without any.
import type { Database } from '~/types/database.types'
import type { DocRoute } from '~/utils/newTimetable'

interface Row { id: string, name: string | null, status: string, valid_from: string | null, routes: DocRoute[] | null }
const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const text = useText()
const { today, day } = usePatternDays()

const rows = shallowRef<Row[]>([])
let shownFor: string | null = null
const { error } = useOperatorLoader(async (operatorId, isStale) => {
  if (shownFor !== operatorId) {
    rows.value = []
    shownFor = operatorId
  }
  const { data, error: err } = await supabase.from('timetable_draft').select('id, name, status, valid_from, routes:content->routes')
    .eq('operator_id', operatorId)
    .or(`status.eq.open,and(status.eq.applied,valid_from.gt.${today()})`)
    .order('created_at', { ascending: false })
  if (isStale()) return
  if (err) throw err
  rows.value = data as unknown as Row[]
})
const nameOf = (r: Row) => r.name || (r.routes ?? []).map(x => text(x.name) || x.key).join(locale.value === 'ja' ? '、' : ', ') || t('newTimetable.title')
const stateOf = (r: Row) => (r.status === 'applied' ? t('newTimetable.listStarts', { day: day(r.valid_from!) }) : t('newTimetable.listPrepared'))
</script>

<template>
  <div>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-card v-if="rows.length > 0" border flat class="mb-4" data-testid="new-timetables">
      <v-list>
        <v-list-subheader>{{ t('newTimetable.title') }}</v-list-subheader>
        <v-list-item v-for="r in rows" :key="r.id" :to="`/timetable/${r.id}`" prepend-icon="mdi-timetable" append-icon="mdi-chevron-right" :title="nameOf(r)" :subtitle="stateOf(r)" />
      </v-list>
    </v-card>
  </div>
</template>
