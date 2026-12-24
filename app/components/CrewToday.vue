<script setup lang="ts">
// Today: what the crew told riders about a delay, with "Withdraw", and the
// crew's new notes (office#201). For owners and editors. The page says when
// to read again (`changed`, from its staff stream); this reads by itself
// first, for another operator, and back online.
import type { Database } from '~/types/database.types'
import type { LateMessage, ShiftNote } from '~/utils/crewMessages'
import { SOON_MS } from '~/utils/staffStream'

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()
const staffNames = useStaffNames()

interface LateTrip {
  kind: string
  title: unknown
  trip: { start_time: number } | null
  route: { name: unknown, short_name: string | null } | null
}
type LateRow = LateMessage & { trip: LateTrip | null }
type NoteRow = ShiftNote & { shift: { vehicle_name: string } | null }
const late = shallowRef<LateRow[]>([])
const notes = shallowRef<NoteRow[]>([])

// The trip through the staff view: its columns are for staff only (server#87).
const LATE_SELECT: string = 'id, user_id, minutes, reason, created_at, goes_out_at, sent_at, ended_at, ended_how, '
  + 'trip:staff_trip_instance(kind, title, trip(start_time), route(name, short_name))'

let shownFor: string | null = null
const { error, refresh } = useOperatorLoader(async (operatorId, isStale) => {
  // Never another operator's, also when the read fails.
  if (shownFor !== operatorId) {
    late.value = []
    notes.value = []
    shownFor = operatorId
  }
  const now = new Date()
  const today = dateInTimeZone(now, op.timezone.value)
  const [l, n] = await Promise.all([
    supabase.from('late_message').select(LATE_SELECT)
      .eq('operator_id', operatorId)
      // Also one from before midnight that riders still see.
      .or(`created_at.gte."${dateRange(today, today, op.timezone.value).start}",ended_at.is.null`)
      .order('created_at', { ascending: false }),
    supabase.from('shift_note').select(`${SHIFT_NOTE_COLUMNS}, shift(vehicle_name)`)
      .eq('operator_id', operatorId)
      .gte('created_at', new Date(now.getTime() - RECENT_NOTES_HOURS * 3_600_000).toISOString())
      .order('written_at', { ascending: false }),
  ])
  if (isStale()) return
  for (const res of [l, n]) if (res.error) throw res.error
  late.value = (l.data as unknown as LateRow[]).filter(listedLate)
  notes.value = n.data as unknown as NoteRow[]
  const people = [...late.value, ...notes.value].flatMap(x => x.user_id ?? [])
  if (people.length > 0) await staffNames.ensureNames(operatorId, [...new Set(people)], isStale)
})

// A burst of changes is read once.
let soon: ReturnType<typeof setTimeout> | undefined
function changed() {
  if (soon !== undefined) return
  soon = setTimeout(() => {
    soon = undefined
    void refresh()
  }, SOON_MS)
}
onBeforeUnmount(() => clearTimeout(soon))
defineExpose({ changed, refresh })

const clock = (iso: string | null) => (iso ? formatClock(iso, op.timezone.value) : '')
function tripName(m: LateRow): string {
  const trip = m.trip
  if (!trip) return t('shifts.trip')
  if (trip.kind === 'live') return text(trip.title) || t('today.liveTrip')
  return [trip.trip ? formatTimeOfDay(trip.trip.start_time) : '', trip.route ? text(trip.route.name) : ''].filter(Boolean).join(' ') || t('shifts.trip')
}
function stateText(m: LateRow): string {
  const state = lateState(m)
  const time = clock({ waiting: m.goes_out_at, sent: m.sent_at, notSent: null, withdrawn: m.ended_at, replaced: m.sent_at, tripOver: m.sent_at }[state])
  return t(`lateMessages.states.${state}`, { time })
}
const isOver = (m: LateRow) => !!m.ended_at

const withdrawing = ref<LateRow | null>(null)
const withdrawOpen = computed({ get: () => !!withdrawing.value, set: (v) => { if (!v) withdrawing.value = null } })
const busy = ref(false)
async function withdraw() {
  const m = withdrawing.value
  if (!m || busy.value) return
  busy.value = true
  const { data, error: err } = await supabase.rpc('withdraw_late_message', { p_id: m.id })
  busy.value = false
  if (err) return notify.error(err)
  withdrawing.value = null
  const status = (data as { status?: string } | null)?.status
  notify.success(t(`lateMessages.answers.${status === 'not_sent' ? 'notSent' : status === 'already_over' ? 'alreadyOver' : 'withdrawn'}`))
  await refresh()
}
function noteDeleted(id: string) {
  notes.value = notes.value.filter(n => n.id !== id)
}
const busOf = (n: ShiftNote) => (n as NoteRow).shift?.vehicle_name ?? null
</script>

<template>
  <div>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4" data-testid="crew-today-failed">{{ t('crewNotes.loadFailed') }}</v-alert>

    <section v-if="late.length > 0" class="mb-6" :aria-label="t('lateMessages.title')" data-testid="late-messages">
      <h2 class="text-subtitle-1 mb-2">{{ t('lateMessages.title') }}</h2>
      <v-card v-for="m in late" :key="m.id" border flat class="mb-2" data-testid="late-message">
        <v-card-text class="d-flex flex-wrap align-center ga-3 py-2">
          <v-icon icon="mdi-bullhorn-outline" size="small" class="text-medium-emphasis" />
          <div class="flex-grow-1 text-body-2" style="min-width: 0">
            <div>
              <span class="font-weight-bold">{{ tripName(m) }}</span>
              {{ t('lateMessages.about', { n: m.minutes }) }}<template v-if="m.reason !== 'other'"> · {{ t(`lateMessages.reasons.${m.reason}`) }}</template>
            </div>
            <div class="text-caption text-medium-emphasis tabular" data-testid="late-message-state">{{ stateText(m) }} · {{ staffNames.label(m.user_id) }}</div>
          </div>
          <v-btn v-if="!isOver(m)" size="small" variant="tonal" data-testid="late-message-withdraw" @click="withdrawing = m">{{ t('lateMessages.withdraw') }}</v-btn>
        </v-card-text>
      </v-card>
    </section>

    <section v-if="notes.length > 0" class="mb-6" :aria-label="t('crewNotes.new')" data-testid="crew-notes">
      <h2 class="text-subtitle-1">{{ t('crewNotes.new') }}</h2>
      <p class="text-caption text-medium-emphasis mb-2">
        {{ t('crewNotes.newHint') }}
        <NuxtLink to="/shifts">{{ t('nav.shifts') }}</NuxtLink>
      </p>
      <ShiftNotes :notes="notes" :name="staffNames.label" :bus="busOf" @deleted="noteDeleted" @changed="refresh" />
    </section>

    <ConfirmDialog
      v-model="withdrawOpen"
      :title="t('lateMessages.withdrawTitle')"
      :text="t(withdrawing && !withdrawing.sent_at ? 'lateMessages.stopText' : 'lateMessages.withdrawText')"
      :confirm-label="t('lateMessages.withdraw')"
      confirm-color="primary"
      :busy="busy"
      @confirm="withdraw"
    />
  </div>
</template>
