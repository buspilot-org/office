<script setup lang="ts">
// On Today, for owners and editors (office#217): a timetable that runs out
// within 30 days, with one button to extend it. After its last day no bus
// runs any more, also for timetables entered by hand.
import type { Database } from '~/types/database.types'
import type { TimetableEnd } from '~/utils/timetableEnds'

/** How many are listed: the page then does not say that nothing needs attention. */
const count = defineModel<number>('count', { default: 0 })
const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()
const { loadSchedule } = useScheduleData()
const { holidays, loadHolidays } = useNationalHolidays()
const { routes: loadRoutes } = useReferenceData()
const { today, day } = usePatternDays()

const ends = shallowRef<(TimetableEnd & { names: string })[]>([])
let shownFor: string | null = null
const { error, refresh, reload } = useOperatorLoader(async (operatorId, isStale) => {
  if (shownFor !== operatorId) {
    ends.value = []
    shownFor = operatorId
  }
  const now = today()
  // Most days nothing ends soon: the timetable is only read when something does.
  const { data, error: err } = await supabase.from('service_calendar').select('id').eq('operator_id', operatorId)
    .gte('end_date', now).lte('end_date', addDays(now, ENDS_SOON_DAYS)).limit(1)
  if (isStale()) return
  if (err) throw err
  if (data.length === 0) {
    ends.value = []
    return
  }
  const [schedule, routes, , drafts] = await Promise.all([
    loadSchedule(operatorId),
    loadRoutes(operatorId),
    loadHolidays(),
    supabase.from('timetable_draft').select('valid_from, changed:changes->calendar_changes').eq('operator_id', operatorId).eq('status', 'applied').gt('valid_from', now),
  ])
  if (isStale()) return
  if (drafts.error) throw drafts.error
  // Calendars a new timetable has ended the day before it starts, or earlier.
  const endOf = new Map(schedule.calendars.map(c => [c.id, c.end_date]))
  const onPurpose = new Set((drafts.data as unknown as { valid_from: string, changed: { calendar_id: string }[] | null }[])
    .flatMap(d => (d.changed ?? []).filter(c => (endOf.get(c.calendar_id) ?? '9') < d.valid_from).map(c => c.calendar_id)))
  const names = new Map(routes.map(r => [r.id, text(r.name)]))
  ends.value = timetableEnds(schedule.trips, schedule.patterns, schedule.calendars, new Set(routes.filter(r => r.active).map(r => r.id)), now, onPurpose)
    .map(e => ({ ...e, names: e.routeIds.map(id => names.get(id)).filter(Boolean).join(locale.value === 'ja' ? '、' : ', ') }))
})
watch([ends, error], () => {
  count.value = ends.value.length + (error.value ? 1 : 0)
}, { immediate: true })
defineExpose({ refresh })

// Extend
const knownUntil = computed(() => holidaysKnownUntil(holidays.value ?? []))
const suggestion = (e: TimetableEnd) => (e.canExtend ? longerUntil(e, knownUntil.value) : null)
const extending = shallowRef<(TimetableEnd & { names: string }) | null>(null)
const open = computed({ get: () => !!extending.value, set: (v) => { if (!v) extending.value = null } })
const until = ref('')
const busy = ref(false)
watch(op.currentId, () => { extending.value = null })
const sameEnd = (a: TimetableEnd, b: TimetableEnd) => a.canExtend && b.canExtend && a.lastDay === b.lastDay && a.calendarIds.join() === b.calendarIds.join() && a.routeIds.join() === b.routeIds.join()
function start(e: TimetableEnd & { names: string }) {
  extending.value = e
  until.value = suggestion(e) ?? ''
}
const max = computed(() => (extending.value?.needsHolidays ? knownUntil.value ?? undefined : undefined))
const valid = computed(() => !!extending.value && until.value > extending.value.lastDay && (!max.value || until.value <= max.value))
async function extend() {
  const e = extending.value
  const operatorId = op.currentId.value
  const end = until.value
  if (!e || !operatorId || !valid.value || busy.value) return
  busy.value = true
  try {
    // The page may have been open for hours: somebody may have set the next
    // timetable since, and this one would then run beside it.
    await reload()
    if (op.currentId.value !== operatorId) return
    if (error.value) return notify.problem(t('common.loadFailed', { message: error.value }))
    let saved = 0
    if (ends.value.some(x => sameEnd(x, e))) {
      // Never shorter than somebody else has made it since.
      const { data, error: err } = await supabase.from('service_calendar').update({ end_date: end })
        .eq('operator_id', operatorId).in('id', e.calendarIds).lt('end_date', end).select('id')
      if (err) return notify.error(err)
      saved = data.length
      await reload()
    }
    extending.value = null
    if (saved > 0) notify.success(t('timetableEnds.extended', { day: day(end) }))
    else notify.info(t('timetableEnds.changedMeanwhile'))
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <div>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-2">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-alert v-for="e in ends" :key="e.calendarIds.join()" type="warning" variant="tonal" density="compact" icon="mdi-calendar-end" class="mb-2" data-testid="timetable-ends">
      {{ t(e.whole ? 'timetableEnds.text' : 'timetableEnds.some', { names: e.names, day: day(e.lastDay) }) }}
      <template #append>
        <v-btn v-if="suggestion(e)" size="small" variant="tonal" data-testid="extend-timetable" @click="start(e)">{{ t('timetableEnds.extend') }}</v-btn>
        <NuxtLink v-else to="/schedule">{{ t('timetableEnds.see') }}</NuxtLink>
      </template>
    </v-alert>
    <ConfirmDialog v-model="open" :title="t('timetableEnds.title')" :text="t('timetableEnds.ask', { names: extending?.names ?? '' })" :confirm-label="t('timetableEnds.extend')" confirm-color="primary" :busy="busy" @confirm="extend">
      <v-card-text class="pt-0">
        <v-text-field v-model="until" type="date" :max="max" :label="t('newTimetable.lastDay')" :error-messages="valid ? [] : [max ? t('timetableEnds.between', { from: day(extending?.lastDay ?? today()), until: day(max) }) : t('timetableEnds.after', { from: day(extending?.lastDay ?? today()) })]" data-testid="extend-until" />
        <p class="text-body-2">{{ t('timetableEnds.closedDays') }}</p>
      </v-card-text>
    </ConfirmDialog>
  </div>
</template>
