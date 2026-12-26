<script setup lang="ts">
// A new timetable before it starts (office#217): what it changes, the finished
// timetable for a day, from which day it is used, and taking it back until two
// days before. The server works out the changes (preview_timetable_draft) and
// refuses to start one that is no longer what the page shows.
import type { Database } from '~/types/database.types'
import type { GeneralPoint } from '~/utils/newTimetable'
import type { DocChange } from '~/utils/timetableAnswers'
import type { NewTimetable, ShiftLoss } from '~/composables/useNewTimetable'

definePageMeta({ roles: ['owner', 'editor'] })

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()
const pageRoute = useRoute()
const { holidays } = useNationalHolidays()
const { today, day } = usePatternDays()
const id = String((pageRoute.params as { id: string }).id)
const { draft, preview, oldTrips, calendars, published, withoutLine, losses, loaded, loading, error, reload, refresh, save, staffNames } = useNewTimetable(() => id)
const { routes: loadRoutes } = useReferenceData()

const routeNames = shallowRef<Map<string, string>>(new Map())
watch(losses, async (list) => {
  const operatorId = op.currentId.value
  if (list.length === 0 || !operatorId) return
  const rows = await loadRoutes(operatorId).catch(() => [])
  routeNames.value = new Map(rows.map(r => [r.id, text(r.name)]))
})

const ready = computed(() => (isReady(preview.value) ? preview.value : null))
const changes = computed(() => (draft.value && ready.value ? routeChanges(draft.value.content, ready.value) : []))
const checks = computed(() => relevantChecks(preview.value?.checks ?? []))
const points = computed(() => openPoints(checks.value))
const list = (names: string[]) => names.join(locale.value === 'ja' ? '、' : ', ')
const title = computed(() => draft.value?.name || list((draft.value?.content.routes ?? []).map(r => text(r.name) || r.key)) || t('newTimetable.title'))

// Dates. The server takes at most two years (server: timetable_draft).
const MAX_DAYS = 731
const from = ref('')
const until = ref('')
watch(draft, (d, old) => {
  // A date somebody is typing stays when something else is saved.
  const typing = !!d && d.id === old?.id && (from.value !== (old.valid_from ?? '') || until.value !== (old.valid_until ?? ''))
  if (typing) return
  from.value = d?.valid_from ?? ''
  until.value = d?.valid_until ?? ''
})
const datesChanged = computed(() => !!draft.value && (from.value !== (draft.value.valid_from ?? '') || until.value !== (draft.value.valid_until ?? '')))
const tooLong = computed(() => !!from.value && !!until.value && until.value > addDays(from.value, MAX_DAYS))
const datesValid = computed(() => !!from.value && !!until.value && until.value >= from.value && !tooLong.value)

const busy = ref(false)
/** Runs one change at a time; an answer of the server that the page is out of date shows the new state. */
async function run(change: () => Promise<unknown>): Promise<boolean> {
  if (busy.value) return false
  busy.value = true
  try {
    await change()
    return true
  }
  catch (err) {
    const reason = timetableRefusal(err)
    if (reason === 'preview_again' || reason === 'open_points') {
      await reload()
      notify.info(t('newTimetable.changedMeanwhile'))
      return true
    }
    if (reason && ['open', 'applied', 'taken_back', 'discarded'].includes(reason)) {
      await reload()
      notify.info(t('newTimetable.doneMeanwhile'))
      return true
    }
    if (reason && ['too_late', 'newer', 'has_runs', 'edited'].includes(reason)) {
      notify.problem(t(`newTimetable.cantTakeBack.${reason}`))
      return true
    }
    notify.error(err)
    return false
  }
  finally {
    busy.value = false
  }
}
/** Dates, answers or the timetable itself. */
async function change(values: Parameters<typeof save>[0]) {
  const saved = await save(values)
  await refresh()
  if (!saved) notify.info(t('newTimetable.changedMeanwhile'))
}
// Answers can be taken back one by one, as long as nobody has changed the timetable since.
const UNDO_MAX = 20
const undoable = shallowRef<{ before: Pick<NewTimetable, 'content' | 'answers'>, after: string }[]>([])
const stateOf = (d: NewTimetable) => JSON.stringify([d.content, d.answers])
const answer = (values: DocChange) => run(async () => {
  const d = draft.value
  const saved = await save(values)
  await refresh()
  if (!saved) return notify.info(t('newTimetable.changedMeanwhile'))
  if (d && draft.value) undoable.value = [...undoable.value, { before: { content: d.content, answers: d.answers }, after: stateOf(draft.value) }].slice(-UNDO_MAX)
})
const canUndo = computed(() => undoable.value.length > 0 && !!draft.value && stateOf(draft.value) === undoable.value.at(-1)!.after)
const undo = () => run(async () => {
  const last = undoable.value.at(-1)
  if (!last || !canUndo.value) return
  const saved = await save({ content: last.before.content, answers: last.before.answers ?? {} })
  await refresh()
  undoable.value = saved ? undoable.value.slice(0, -1) : []
  if (!saved) notify.info(t('newTimetable.changedMeanwhile'))
})
const saveDates = () => run(() => change({ valid_from: from.value, valid_until: until.value }))
const choosePair = (tripId: string, trip: number | null) => run(() => change({ answers: withPair(draft.value!.answers, tripId, trip) }))

function pointText(p: GeneralPoint): string {
  const d = (v: unknown) => (typeof v === 'string' ? day(v) : '')
  const doc = draft.value?.content
  switch (p.code) {
    case 'date_too_early': return t('newTimetable.point.date_too_early', { day: d(p.earliest) })
    case 'until_beyond_holidays': return t('newTimetable.point.until_beyond_holidays', { day: d(p.last) })
    case 'route_gone': return t('newTimetable.point.route_gone', { name: text(doc?.routes.find(r => r.key === p.route)?.name) })
    case 'days_empty': return t('newTimetable.point.days_empty', { name: doc?.days.find(x => x.key === p.days)?.name ?? '' })
    case 'waiting_timetable': return t('newTimetable.point.waiting_timetable', { day: d(p.valid_from) })
    default: return t(`newTimetable.point.${p.code}`)
  }
}

function lossText(l: ShiftLoss): string {
  const s = l.shift
  const when = l.date ? formatServiceDay(l.date, locale.value) : s?.days ? weekdaysToIndexes(s.days).map(i => t(`weekday.short.${i}`)).join(' ') : ''
  const who = s?.userId ? staffNames.names.value.get(s.userId) : null
  const shift = [when, s && `${s.from}–${s.to}`, who].filter(Boolean).join(' · ')
  const trip = [l.start === null ? null : formatTimeOfDay(l.start), l.routeId && routeNames.value.get(l.routeId)].filter(Boolean).join(' ')
  return t('newTimetable.shiftLoses', { shift, trip })
}

// Start
const starting = ref(false)
const first = computed(() => !!ready.value && ready.value.ending.length === 0 && ready.value.trips.every(x => !x.trip_id))
/** From today or tomorrow on, it can't be taken back. */
const forGood = computed(() => !!draft.value?.valid_from && lastTakeBackDay(draft.value.valid_from) < today())
const startText = computed(() => {
  const d = draft.value
  if (!d?.valid_from || !d.valid_until) return ''
  const names = { day: day(d.valid_from), until: day(d.valid_until) }
  return first.value ? t('newTimetable.startsFirst', names) : t('newTimetable.startsNext', names)
})
const notes = computed(() => {
  const d = draft.value
  if (!d?.valid_from) return []
  return [
    (ready.value?.takes_back.length ?? 0) > 0 && t('newTimetable.replacesWaiting'),
    published.value && (d.valid_from <= addDays(today(), FEED_DAYS_AHEAD)
      ? t('newTimetable.publishedSoon')
      : t('newTimetable.publishedLater', { day: day(addDays(d.valid_from, -FEED_DAYS_AHEAD)) })),
    withoutLine.value.length > 0 && t('newTimetable.withoutLine', { names: list(withoutLine.value.map(r => text(r.name) || r.key)) }),
  ].filter((x): x is string => !!x)
})
const mayStart = computed(() => !op.supportUntil.value)
const canStart = computed(() => mayStart.value && !!preview.value?.can_apply && !datesChanged.value && !loading.value && !error.value)
async function start() {
  const p = ready.value
  if (!p || !canStart.value) return
  const done = await run(async () => {
    const { error: err } = await supabase.rpc('apply_timetable_draft', { p_id: id, p_fingerprint: p.fingerprint })
    if (err) throw err
    await reload()
    notify.success(t('newTimetable.started'))
  })
  if (done) starting.value = false
}

// Take back, or not use it at all
const canTakeBack = computed(() => mayStart.value && draft.value?.status === 'applied' && !forGood.value)
const takingBack = ref(false)
async function takeBack() {
  const done = await run(async () => {
    const { error: err } = await supabase.rpc('take_back_timetable_draft', { p_id: id })
    if (err) throw err
    await reload()
    notify.success(t('newTimetable.tookBack'))
  })
  if (done) takingBack.value = false
}
const discarding = ref(false)
async function discard() {
  const done = await run(async () => {
    const { error: err } = await supabase.rpc('discard_timetable_draft', { p_id: id })
    if (err) throw err
    await reload()
  })
  if (done) discarding.value = false
}
watch(op.currentId, () => {
  starting.value = takingBack.value = discarding.value = false
})
const appliedText = computed(() => {
  const d = draft.value
  if (d?.status !== 'applied' || !d.valid_from || !d.valid_until) return ''
  if (d.valid_until < today()) return t('newTimetable.isOver', { day: day(d.valid_until) })
  if (d.valid_from <= today()) return t('newTimetable.isUsed', { day: day(d.valid_from) })
  return t('newTimetable.willBeUsed', { day: day(d.valid_from) })
})
</script>

<template>
  <div>
    <NuxtLink to="/schedule" class="text-body-2">{{ t('newTimetable.back') }}</NuxtLink>
    <PageHeader :title="t('newTimetable.title')" :subtitle="draft ? title : ''" class="mt-1">
      <v-btn v-if="draft?.status === 'open'" variant="text" :disabled="busy" data-testid="discard-timetable" @click="discarding = true">{{ t('newTimetable.discard') }}</v-btn>
      <v-btn v-if="canTakeBack" variant="tonal" prepend-icon="mdi-undo" :disabled="busy" data-testid="take-back-timetable" @click="takingBack = true">{{ t('newTimetable.takeBack') }}</v-btn>
    </PageHeader>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-progress-linear v-if="loading" indeterminate class="mb-2" />
    <EmptyState v-if="loaded && !draft" icon="mdi-timetable" :title="t('newTimetable.notFound')" :text="t('newTimetable.notFoundText')" />

    <template v-if="draft">
      <v-alert v-if="draft.status === 'applied'" type="success" variant="tonal" class="mb-4" data-testid="timetable-applied">
        {{ appliedText }}
        <template v-if="canTakeBack">{{ t('newTimetable.takeBackUntil', { day: day(lastTakeBackDay(draft.valid_from!)) }) }}</template>
      </v-alert>
      <v-alert v-else-if="draft.status !== 'open'" type="info" variant="tonal" class="mb-4" data-testid="timetable-closed">{{ t(`newTimetable.closed.${draft.status}`) }}</v-alert>

      <template v-if="draft.status === 'open'">
        <v-card border flat class="mb-4">
          <v-card-text>
            <v-form class="d-flex flex-wrap ga-3 align-center" @submit.prevent="saveDates">
              <v-text-field v-model="from" type="date" :label="t('newTimetable.firstDay')" style="max-width: 220px" hide-details :disabled="busy" data-testid="timetable-from" />
              <v-text-field v-model="until" type="date" :min="from" :label="t('newTimetable.lastDay')" style="max-width: 220px" hide-details :disabled="busy" data-testid="timetable-until" />
              <v-btn v-if="datesChanged" type="submit" color="primary" variant="tonal" :loading="busy" :disabled="!datesValid" data-testid="save-dates">{{ t('newTimetable.saveDates') }}</v-btn>
            </v-form>
            <div v-if="datesChanged" class="text-caption text-medium-emphasis mt-2">{{ tooLong ? t('newTimetable.tooLong') : t('newTimetable.datesHint') }}</div>
          </v-card-text>
        </v-card>

        <section v-if="points.general.length > 0" class="mb-4" data-testid="timetable-points">
          <h2 class="text-subtitle-1 mb-2">{{ t('newTimetable.points') }}</h2>
          <v-alert v-for="p in points.general" :key="p.id" type="warning" variant="tonal" density="compact" class="mb-2">{{ pointText(p) }}</v-alert>
        </section>

        <TimetablePlaces :draft="draft" :checks="checks" :general="points.general" :busy="busy || loading" :change="answer" :undo="canUndo ? undo : null" />

        <section v-if="ready" class="mb-6">
          <h2 class="text-subtitle-1 mb-2">{{ t('newTimetable.whatChanges') }}</h2>
          <v-expansion-panels multiple variant="accordion">
            <TimetableRouteChanges v-for="c in changes" :key="c.key" :changes="c" :doc="draft.content" :old-trips="oldTrips" :calendars="calendars" :busy="busy" :choose="choosePair" />
          </v-expansion-panels>
        </section>

        <section v-if="losses.length > 0" class="mb-6" data-testid="shifts-losing">
          <h2 class="text-subtitle-1 mb-2">{{ t('newTimetable.shifts') }}</h2>
          <v-alert type="warning" variant="tonal" density="compact">
            {{ t('newTimetable.shiftsText') }}
            <ul class="ps-5 my-1"><li v-for="(l, i) in losses" :key="i">{{ lossText(l) }}</li></ul>
            <NuxtLink v-if="mayStart" to="/dispatch">{{ t('newTimetable.toDispatch') }}</NuxtLink>
          </v-alert>
        </section>
      </template>

      <section v-if="draft.valid_from && draft.valid_until && draft.valid_until >= draft.valid_from" class="mb-6">
        <h2 class="text-subtitle-1 mb-2">{{ t('newTimetable.onDay') }}</h2>
        <TimetableOnDay :doc="draft.content" :from="draft.valid_from" :until="draft.valid_until" :holidays="holidays ?? []" />
      </section>

      <template v-if="draft.status === 'open'">
        <v-alert v-if="!mayStart" type="info" variant="tonal" density="compact" class="mb-3" data-testid="support-cant-start">{{ t('newTimetable.supportCant') }}</v-alert>
        <v-btn color="primary" size="large" :disabled="!canStart || busy" data-testid="start-timetable" @click="starting = true">
          {{ draft.valid_from ? t('newTimetable.startOn', { day: day(draft.valid_from) }) : t('newTimetable.start') }}
        </v-btn>
      </template>
    </template>

    <ConfirmDialog v-model="starting" :title="t('newTimetable.startTitle')" :text="startText" :confirm-label="t('newTimetable.start')" confirm-color="primary" :busy="busy" @confirm="start">
      <v-card-text class="pt-0" data-testid="start-notes">
        <p v-for="n in notes" :key="n" class="mb-2">{{ n }}</p>
        <v-alert v-if="forGood" type="warning" variant="tonal" density="compact" data-testid="cant-take-back">{{ t('newTimetable.forGood') }}</v-alert>
        <p v-else-if="draft?.valid_from">{{ t('newTimetable.takeBackUntil', { day: day(lastTakeBackDay(draft.valid_from)) }) }}</p>
      </v-card-text>
    </ConfirmDialog>
    <ConfirmDialog v-model="takingBack" :title="t('newTimetable.takeBackTitle')" :text="t('newTimetable.takeBackText')" :confirm-label="t('newTimetable.takeBack')" :busy="busy" @confirm="takeBack" />
    <ConfirmDialog v-model="discarding" :title="t('newTimetable.discardTitle')" :text="t('newTimetable.discardText')" :confirm-label="t('newTimetable.discard')" :busy="busy" @confirm="discard" />
  </div>
</template>
