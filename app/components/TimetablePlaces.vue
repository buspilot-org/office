<script setup lang="ts">
// What is open in a new timetable, one point after the other (office#216):
// which stop is meant, where a new one is, on which days a kind of day runs,
// and times that can't be right. Below it, the days of each kind of day and
// what is worth knowing.
import type { Database } from '~/types/database.types'
import type { NewTimetable } from '~/composables/useNewTimetable'
import type { DocDay, TimetableCheck } from '~/utils/newTimetable'
import type { DocChange, Place, StopChoice } from '~/utils/timetableAnswers'
import type { StopItem } from '~/utils/stopList'
import type { LngLat } from '~/utils/wkb'

const props = defineProps<{
  draft: NewTimetable
  checks: TimetableCheck[]
  /** Those with a sentence of their own on the page. */
  general: TimetableCheck[]
  busy: boolean
  /** Saves; true when it is done. */
  change: (values: DocChange) => Promise<boolean>
  /** Takes the last answer back; null: there is none. */
  undo: (() => Promise<boolean>) | null
}>()

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const text = useText()
const { today } = usePatternDays()
const { routes: loadRoutes } = useReferenceData()

const stops = shallowRef<StopItem[]>([])
const ownRoutes = shallowRef<{ id: string, name: unknown, short_name: string | null }[]>([])
const { error } = useOperatorLoader(async (operatorId, isStale) => {
  const [s, r] = await Promise.all([cachedStops(supabase, operatorId, { today: today() }), loadRoutes(operatorId)])
  if (isStale()) return
  stops.value = s.stops
  ownRoutes.value = r.map(x => ({ id: x.id, name: x.name, short_name: x.short_name }))
})

const SHOWN = 10
const all = ref(false)
const doc = computed(() => props.draft.content)
const places = computed(() => placesToCheck(props.checks, props.general))
const shown = computed(() => (all.value ? places.value : places.value.slice(0, SHOWN)))
const list = (names: string[]) => names.join(locale.value === 'ja' ? '、' : ', ')

const docStop = (key: unknown) => doc.value.stops.find(s => s.key === key)
const stopName = (key: unknown) => text(docStop(key)?.name) || '—'
const routeName = (key: unknown) => text(doc.value.routes.find(r => r.key === key)?.name) || '—'
const dayName = (key: unknown) => doc.value.days.find(d => d.key === key)?.name ?? '—'
const way = (d: 0 | 1 | null | undefined) => (d === 0 ? t('newTimetable.place.out') : d === 1 ? t('newTimetable.place.back') : null)
const tripsOf = (c: TimetableCheck) => (Array.isArray(c.trips) ? c.trips : [c.trip]).filter((x): x is number => typeof x === 'number')
function tripName(i: number | undefined): string {
  const trip = doc.value.trips[i ?? -1]
  if (!trip) return '—'
  return [trip.stops[0]?.[1], [routeName(trip.route), way(trip.direction)].filter(Boolean).join(' '), dayName(trip.days)].filter(Boolean).join(' · ')
}

/** Each code has its sentence; one we don't know yet is still counted. */
const CODES = ['stop_gone', 'stop_without_place', 'stop_without_reading', 'stop_several', 'stop_similar', 'stops_same_name', 'days_unknown', 'route_same_name', 'route_without_trips', 'trip_too_short', 'time_unreadable', 'time_backwards', 'starts_too_late', 'long_wait', 'trip_far_from_others', 'trips_twice']
function say(p: Place): string {
  const c = p.check
  if (!CODES.includes(c.code)) return t('newTimetable.place.unknown')
  const trip = tripsOf(c)[0]
  const at = typeof c.stop_index === 'number' ? doc.value.trips[trip ?? -1]?.stops[c.stop_index] : undefined
  const ids = Array.isArray(c.stop_ids) ? c.stop_ids : []
  const code = c.code === 'long_wait' && c.level === 'must_fix' ? 'far_too_long_wait' : c.code
  return t(`newTimetable.place.${code}`, {
    name: p.about === 'stop' ? stopName(c.stop ?? (c.stops as unknown[] | undefined)?.[0]) : p.about === 'days' ? dayName(c.days) : p.about === 'route' ? routeName(c.route) : '',
    others: list(ids.slice(0, 3).map(id => text(stops.value.find(s => s.id === id)?.name) || '—')),
    trip: tripName(trip),
    stop: at ? stopName(at[0]) : '',
    time: at ? [...new Set([at[1], at[2]].filter(Boolean))].join('–') : '',
    n: c.code === 'stops_same_name' ? (c.stops as unknown[]).length : tripsOf(c).length,
  })
}
function whereStop(key: unknown): string {
  const n = typeof key === 'string' ? neighbours(doc.value, key) : null
  if (!n) return ''
  return [
    [routeName(n.route), way(n.direction)].filter(Boolean).join(' '),
    n.before && t('newTimetable.place.before', { name: stopName(n.before) }),
    n.after && t('newTimetable.place.after', { name: stopName(n.after) }),
  ].filter(Boolean).join(' · ')
}
/** The only existing stop it may be, by a similar name. */
const similar = (p: Place) => {
  const ids = p.check.code === 'stop_similar' && Array.isArray(p.check.stop_ids) ? p.check.stop_ids : []
  return ids.length === 1 ? stops.value.find(s => s.id === ids[0]) : undefined
}
/** A missing reading of a stop that exists is entered on the page of stops. */
const readingAt = (p: Place) => (p.codes.every(c => c === 'stop_without_reading') ? ownStopOf(docStop(p.check.stop), stops.value) : null)
const sameRoutes = (p: Place) => {
  const ids = (Array.isArray(p.check.route_ids) ? p.check.route_ids : []) as string[]
  // Not one that another route of this timetable replaces already.
  const free = ids.filter(id => !doc.value.routes.some(r => r.route_id === id))
  return ownRoutes.value.filter(r => free.includes(r.id))
}

// After an answer its card is gone, and with it the focus: on to what is left.
const box = ref<HTMLElement | null>(null)
let opener: HTMLElement | null = null
const uid = useId()
async function goOn() {
  await nextTick()
  if (opener?.isConnected && !(opener as HTMLButtonElement).disabled) opener.focus()
  else box.value?.querySelector<HTMLElement>('h2')?.focus()
  opener = null
}
async function act(values: DocChange | null): Promise<boolean> {
  const done = values ? await props.change(values) : await props.undo?.() ?? false
  if (done) await goOn()
  return done
}
const remember = () => {
  opener = document.activeElement as HTMLElement | null
}

// Dialogs. They keep what they were opened for while they close.
const stopKey = ref<string | null>(null)
const candidates = ref<string[]>([])
const stopOpen = ref(false)
const near = computed<LngLat | null>(() => {
  for (const key of (stopKey.value && neighbours(doc.value, stopKey.value)?.near) || []) {
    const s = docStop(key)
    if (typeof s?.lat === 'number' && typeof s.lng === 'number') return [s.lng, s.lat]
    const at = ownStopOf(s, stops.value)?.coordinates
    if (at) return at
  }
  return stops.value.find(s => s.coordinates)?.coordinates ?? null
})
function openStop(p: Place) {
  stopKey.value = String(p.check.stop)
  candidates.value = (Array.isArray(p.check.stop_ids) ? p.check.stop_ids : []) as string[]
  remember()
  stopOpen.value = true
}
async function chooseStop(choice: StopChoice) {
  if (await props.change(withStop(doc.value, stopKey.value!, choice, stops.value, candidates.value))) stopOpen.value = false
}
const daysKey = ref<string | null>(null)
const daysOpen = ref(false)
function openDays(key: unknown) {
  daysKey.value = String(key)
  remember()
  daysOpen.value = true
}
async function saveDays(rule: Pick<DocDay, 'weekdays' | 'holidays'>) {
  if (await props.change(withDays(doc.value, props.draft.answers, daysKey.value!, rule))) daysOpen.value = false
}
const tripIndex = ref(-1)
const tripOpen = ref(false)
function openTrip(i: number) {
  tripIndex.value = i
  remember()
  tripOpen.value = true
}
async function saveTrip(times: Parameters<typeof withTripTimes>[2]) {
  if (await props.change(withTripTimes(doc.value, tripIndex.value, times))) tripOpen.value = false
}
// Saved or cancelled: back to where the dialog was opened, if that is still there.
watch([stopOpen, daysOpen, tripOpen], (now, before) => {
  if (before.some((was, i) => was && !now[i])) goOn()
})
const right = (p: Place) => act(withAnswer(props.draft.answers, p.check.id))

function daysText(d: DocDay): string {
  if (d.weekdays === null || d.weekdays === undefined) return t('newTimetable.days.unknown')
  const names = weekdaysToIndexes(d.weekdays).map(i => t(`weekday.short.${i}`)).join(locale.value === 'ja' ? '・' : ', ')
  const mode = d.holidays === 'also' ? (d.weekdays === 0 ? 'only' : 'always') : d.holidays
  const more = (d.closed?.length ?? 0) + (d.extra?.length ?? 0)
  return [names, t(`schedule.calendars.holidaySummary.${mode}`), more > 0 && t('newTimetable.days.dates', { n: more }, more)].filter(Boolean).join(' · ')
}

// Worth knowing: nothing to do before it can start.
const hints = computed(() => {
  const of = (code: string) => props.checks.filter(c => c.level === 'hint' && c.code === code)
  const names = (cs: TimetableCheck[]) => list(cs.slice(0, 5).map(c => stopName(c.stop))) + (cs.length > 5 ? t('newTimetable.hint.more', { n: cs.length - 5 }) : '')
  const reading = of('stop_without_reading')
  const english = of('stop_without_english')
  return [
    ...of('too_fast').map(c => t('newTimetable.hint.too_fast', { name: stopName(c.stop), trip: tripName(c.trip as number) })),
    ...of('weekday_without_trips').map(c => t('newTimetable.hint.weekday_without_trips', { day: t(`weekday.short.${Number(c.weekday) - 1}`) })),
    ...of('dates_outside').map(c => t('newTimetable.hint.dates_outside', { name: dayName(c.days) })),
    ...of('route_not_active').map(c => t('newTimetable.hint.route_not_active', { name: routeName(c.route) })),
    reading.length > 0 && t('newTimetable.hint.stop_without_reading', { names: names(reading) }),
    english.length > 0 && t('newTimetable.hint.stop_without_english', { names: names(english) }),
  ].filter((x): x is string => !!x)
})
</script>

<template>
  <div ref="box">
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <section v-if="places.length > 0" class="mb-6" data-testid="timetable-places">
      <h2 class="text-subtitle-1" tabindex="-1">{{ t('newTimetable.place.title', { n: places.length }, places.length) }}</h2>
      <p class="text-body-2 text-medium-emphasis mb-2">{{ t('newTimetable.place.text') }}</p>
      <v-card v-for="p in shown" :key="p.key" border flat class="mb-2" data-testid="timetable-place" :data-code="p.check.code">
        <v-card-text class="d-flex flex-wrap align-center ga-2">
          <div class="flex-grow-1" style="flex-basis: 280px">
            <div :id="`${uid}-${p.key}`">{{ say(p) }}</div>
            <div v-if="p.about === 'stop'" class="text-caption text-medium-emphasis">{{ whereStop(p.check.stop ?? (p.check.stops as unknown[])[0]) }}</div>
          </div>
          <template v-if="p.check.code === 'stops_same_name'">
            <v-btn :aria-describedby="`${uid}-${p.key}`" variant="tonal" :disabled="busy" @click="act(withOneStop(doc, p.check.stops as string[], stops))">{{ t('newTimetable.place.oneStop') }}</v-btn>
            <v-btn :aria-describedby="`${uid}-${p.key}`" variant="text" :disabled="busy" @click="right(p)">{{ t('newTimetable.place.otherStops') }}</v-btn>
          </template>
          <v-btn v-else-if="p.about === 'stop' && readingAt(p)" :aria-describedby="`${uid}-${p.key}`" variant="tonal" :to="`/stops?stop=${readingAt(p)!.id}`">{{ t('newTimetable.place.toStop') }}</v-btn>
          <template v-else-if="p.about === 'stop'">
            <v-btn v-if="similar(p)" :aria-describedby="`${uid}-${p.key}`" variant="tonal" :disabled="busy" data-testid="same-stop" @click="act(withStop(doc, String(p.check.stop), { id: similar(p)!.id, name: similar(p)!.name }, stops))">{{ t('newTimetable.place.sameStop') }}</v-btn>
            <v-btn :aria-describedby="`${uid}-${p.key}`" :variant="similar(p) ? 'text' : 'tonal'" :disabled="busy" data-testid="open-stop" @click="openStop(p)">{{ p.check.code === 'stop_without_place' || p.check.code === 'stop_without_reading' ? t('newTimetable.place.setStop') : similar(p) ? t('newTimetable.place.notSame') : t('newTimetable.place.pickStop') }}</v-btn>
          </template>
          <v-btn v-else-if="p.about === 'days'" :aria-describedby="`${uid}-${p.key}`" variant="tonal" :disabled="busy" data-testid="open-days" @click="openDays(p.check.days)">{{ t('newTimetable.place.setDays') }}</v-btn>
          <template v-else-if="p.check.code === 'route_same_name'">
            <v-btn v-for="r in sameRoutes(p)" :key="r.id" :aria-describedby="`${uid}-${p.key}`" variant="tonal" :disabled="busy" @click="act(withRoute(doc, draft.answers, String(p.check.route), r))">{{ t('newTimetable.place.useRoute', { name: [text(r.name), r.short_name].filter(Boolean).join(' · ') }) }}</v-btn>
            <v-btn :aria-describedby="`${uid}-${p.key}`" variant="text" :disabled="busy" @click="right(p)">{{ t('newTimetable.place.newRoute') }}</v-btn>
          </template>
          <template v-else-if="p.check.code === 'route_without_trips'">
            <v-btn :aria-describedby="`${uid}-${p.key}`" variant="tonal" :disabled="busy" @click="act(withoutRoute(doc, String(p.check.route)))">{{ t('newTimetable.place.keepRoute') }}</v-btn>
            <v-btn :aria-describedby="`${uid}-${p.key}`" variant="text" :disabled="busy" @click="right(p)">{{ t('newTimetable.place.endRoute') }}</v-btn>
          </template>
          <template v-else-if="p.check.code === 'trips_twice'">
            <v-btn :aria-describedby="`${uid}-${p.key}`" variant="tonal" :disabled="busy" data-testid="one-trip" @click="act(withoutTrips(doc, draft.answers, tripsOf(p.check).slice(1)))">{{ t('newTimetable.place.oneTrip') }}</v-btn>
            <v-btn :aria-describedby="`${uid}-${p.key}`" variant="text" :disabled="busy" @click="right(p)">{{ t('newTimetable.place.right') }}</v-btn>
          </template>
          <template v-else-if="p.about === 'trip'">
            <v-btn v-if="p.check.level === 'question'" :aria-describedby="`${uid}-${p.key}`" variant="tonal" :disabled="busy" data-testid="it-is-right" @click="right(p)">{{ t('newTimetable.place.right') }}</v-btn>
            <!-- With one stop there is no time to put right. -->
            <v-btn v-if="p.check.code !== 'trip_too_short'" :aria-describedby="`${uid}-${p.key}`" :variant="p.check.level === 'question' ? 'text' : 'tonal'" :disabled="busy" data-testid="open-trip" @click="openTrip(tripsOf(p.check)[0]!)">{{ t('newTimetable.place.setTimes') }}</v-btn>
            <v-btn :aria-describedby="`${uid}-${p.key}`" :variant="p.check.code === 'trip_too_short' ? 'tonal' : 'text'" :disabled="busy" data-testid="leave-out-trip" @click="act(withoutTrips(doc, draft.answers, tripsOf(p.check)))">{{ t('newTimetable.place.leaveOut') }}</v-btn>
          </template>
          <v-btn v-else-if="p.check.level === 'question'" :aria-describedby="`${uid}-${p.key}`" variant="tonal" :disabled="busy" @click="right(p)">{{ t('newTimetable.place.right') }}</v-btn>
        </v-card-text>
      </v-card>
      <v-btn v-if="places.length > shown.length" variant="text" @click="all = true">{{ t('newTimetable.place.showAll', { n: places.length }) }}</v-btn>
    </section>

    <v-btn v-if="undo" variant="text" prepend-icon="mdi-undo" class="mb-4" :disabled="busy" data-testid="undo-answer" @click="act(null)">{{ t('newTimetable.place.undo') }}</v-btn>

    <section class="mb-6" data-testid="timetable-day-kinds">
      <h2 class="text-subtitle-1 mb-2" tabindex="-1">{{ t('newTimetable.days.heading') }}</h2>
      <v-card border flat>
        <v-list density="compact">
          <v-list-item v-for="d in doc.days" :key="d.key" :title="d.name" :subtitle="daysText(d)">
            <template #append>
              <v-btn variant="text" size="small" :disabled="busy" :aria-label="t('newTimetable.days.title', { name: d.name })" @click="openDays(d.key)">{{ t('newTimetable.changePair') }}</v-btn>
            </template>
          </v-list-item>
        </v-list>
      </v-card>
    </section>

    <v-expansion-panels v-if="hints.length > 0" variant="accordion" class="mb-6" data-testid="timetable-hints">
      <v-expansion-panel :title="t('newTimetable.hint.title', { n: hints.length }, hints.length)">
        <v-expansion-panel-text>
          <ul class="ps-5"><li v-for="h in hints" :key="h" class="mb-1">{{ h }}</li></ul>
        </v-expansion-panel-text>
      </v-expansion-panel>
    </v-expansion-panels>

    <TimetableStopDialog v-model="stopOpen" :stop="docStop(stopKey) ?? null" :candidates="candidates" :stops="stops" :where="whereStop(stopKey)" :near="near" :busy="busy" @choose="chooseStop" />
    <TimetableDaysDialog v-model="daysOpen" :days="doc.days.find(d => d.key === daysKey) ?? null" :busy="busy" @save="saveDays" />
    <TimetableTripDialog v-model="tripOpen" :trip="doc.trips[tripIndex] ?? null" :title="tripName(tripIndex)" :stop-name="stopName" :busy="busy" @save="saveTrip" />
  </div>
</template>
