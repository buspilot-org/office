<script setup lang="ts">
// One booking or block of a vehicle (vehicle_booking, server#156): create,
// see, edit, cancel, and the trip log after the trip. Staff with the booking
// role (owners, editors, can_book) edit; everyone else sees the details. A
// clash with another booking is shown while typing (read from the calendar)
// and again when the database refuses the save (23P01, no overlaps).
import type { Database } from '~/types/database.types'
import type { Booking, BookingKind } from '~/utils/booking'

const props = defineProps<{
  /** The booking to open; null for a new one. */
  booking: Booking | null
  /** For a new one: what to start with. */
  preset: { kind: BookingKind, vehicleId: string | null, day: string } | null
  vehicles: readonly { id: string, name: string, active: boolean }[]
  /** People who may drive (the operator's staff the signed-in person can see). */
  people: readonly { id: string, label: string }[]
  personLabel: (userId: string | null) => string
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const user = useSupabaseUser()
const op = useOperator()
const notify = useNotify()

const kind = ref<BookingKind>('booking')
const vehicleId = ref<string | null>(null)
const startsAt = ref('')
const endsAt = ref('')
const purpose = ref('')
const driverId = ref<string | null>(null)
const contact = ref('')
const busy = ref(false)
const clashes = ref<Booking[]>([])
const editing = computed(() => op.canBook.value)
const cancelled = computed(() => !!props.booking?.cancelled_at)

watch(open, (isOpen) => {
  if (!isOpen) return
  const b = props.booking
  const tz = op.timezone.value
  // A check still running for the previous booking must not land here.
  clashRun++
  clearTimeout(clashTimer)
  clashes.value = []
  logEditing.value = false
  purposeTouched.value = false
  if (b) {
    kind.value = b.kind
    vehicleId.value = b.vehicle_id
    startsAt.value = toLocalInput(b.starts_at, tz)
    endsAt.value = toLocalInput(b.ends_at, tz)
    purpose.value = b.purpose
    driverId.value = b.driver_id
    contact.value = b.contact ?? ''
  }
  else {
    const p = props.preset
    const day = p?.day ?? dateInTimeZone(new Date(), tz)
    kind.value = p?.kind ?? 'booking'
    vehicleId.value = p?.vehicleId ?? props.vehicles.find(v => v.active)?.id ?? null
    startsAt.value = `${day}T09:00`
    endsAt.value = `${day}T17:00`
    purpose.value = ''
    driverId.value = null
    contact.value = ''
  }
}, { immediate: true })

const vehicleName = (id: string | null) => props.vehicles.find(v => v.id === id)?.name ?? '—'
const vehicleItems = computed(() => props.vehicles
  .filter(v => v.active || v.id === vehicleId.value)
  .map(v => ({ value: v.id, title: v.active ? v.name : `${v.name} (${t('staff.inactive')})` })))
const driverItems = computed(() => {
  const items = props.people.map(p => ({ value: p.id as string | null, title: p.label }))
  if (driverId.value && !items.some(i => i.value === driverId.value)) items.push({ value: driverId.value, title: props.personLabel(driverId.value) })
  return [{ value: null, title: t('bookings.noDriver') }, ...items]
})

const startIso = computed(() => fromLocalInput(startsAt.value, op.timezone.value))
const endIso = computed(() => fromLocalInput(endsAt.value, op.timezone.value))
const spanError = computed(() => {
  if (!startIso.value || !endIso.value) return t('bookings.timesMissing')
  const ms = new Date(endIso.value).getTime() - new Date(startIso.value).getTime()
  if (ms <= 0) return t('bookings.endBeforeStart')
  if (ms > BOOKING_MAX_DAYS * 86400000) return t('bookings.spanTooLong', { n: BOOKING_MAX_DAYS })
  return null
})
const purposeTouched = ref(false)
const purposeError = computed(() => purpose.value.trim() === '' ? (kind.value === 'block' ? t('bookings.reasonMissing') : t('bookings.purposeMissing')) : null)
const valid = computed(() => !!vehicleId.value && !spanError.value && !purposeError.value
  && purpose.value.length <= BOOKING_TEXT_MAX && contact.value.length <= BOOKING_TEXT_MAX)

/** "Bus 2 is already booked 08:00–17:00 for …" (or away for a block). */
function clashText(c: Booking): string {
  const params = { vehicle: vehicleName(c.vehicle_id), span: formatSpan(c, op.timezone.value), purpose: c.purpose }
  return c.kind === 'block' ? t('bookings.clashBlock', params) : t('bookings.clashBooking', params)
}

// Clash check while typing: the calendar of this vehicle for the span. The
// database decides at save time (two people booking at once).
let clashRun = 0
let clashTimer: ReturnType<typeof setTimeout> | undefined
/** With `forUndo`, also for a cancelled booking (before undoing its cancellation). */
async function checkClash(forUndo = false): Promise<Booking[]> {
  const mine = ++clashRun
  if (!vehicleId.value || !startIso.value || !endIso.value || spanError.value || (cancelled.value && !forUndo)) {
    clashes.value = []
    return []
  }
  let q = supabase
    .from('vehicle_booking')
    .select(BOOKING_COLUMNS)
    .eq('vehicle_id', vehicleId.value)
    .is('cancelled_at', null)
    .lt('starts_at', endIso.value)
    .gt('ends_at', startIso.value)
    .order('starts_at')
    .limit(5)
  if (props.booking) q = q.neq('id', props.booking.id)
  const { data, error } = await q
  if (mine !== clashRun) return clashes.value
  // Without the calendar, the save still meets the database's rule.
  clashes.value = error ? [] : (data ?? []) as Booking[]
  return clashes.value
}
watch([open, vehicleId, startsAt, endsAt], () => {
  clearTimeout(clashTimer)
  if (!open.value || !editing.value) return
  // A cancelled booking: whether undoing it would clash.
  clashTimer = setTimeout(() => void checkClash(cancelled.value), 250)
})
onBeforeUnmount(() => clearTimeout(clashTimer))

async function save() {
  const operatorId = op.currentId.value
  if (!operatorId || !valid.value || !vehicleId.value || !startIso.value || !endIso.value) return
  busy.value = true
  const b = props.booking
  const tz = op.timezone.value
  const fields = {
    vehicle_id: vehicleId.value,
    // Unchanged times are not sent again: the inputs hold whole minutes
    // (and an hour that occurs twice when the clocks go back).
    starts_at: b && startsAt.value === toLocalInput(b.starts_at, tz) ? b.starts_at : startIso.value,
    ends_at: b && endsAt.value === toLocalInput(b.ends_at, tz) ? b.ends_at : endIso.value,
    purpose: purpose.value.trim(),
    driver_id: kind.value === 'booking' ? driverId.value : null,
    contact: contact.value.trim() || null,
  }
  // An edit applies only to the booking as it was opened: not when someone
  // cancelled it or changed it meanwhile (updated_at).
  const { data, error } = b
    ? await supabase.from('vehicle_booking').update(fields).eq('id', b.id).is('cancelled_at', null).eq('updated_at', b.updated_at).select('id')
    : await supabase.from('vehicle_booking').insert({ ...fields, operator_id: operatorId, kind: kind.value }).select('id')
  busy.value = false
  if (error) return refused(error)
  if (!data || data.length === 0) return changedOrRefused()
  notify.success(props.booking ? t('common.saved') : kind.value === 'block' ? t('bookings.blockSaved') : t('bookings.bookingSaved'))
  open.value = false
  emit('saved')
}

async function refused(error: { code?: string }) {
  if (isClashError(error)) {
    const found = await checkClash(true)
    notify.problem(found[0] ? clashText(found[0]) : t('bookings.clashUnknown'))
    // The calendar behind the dialog shows the booking that came first.
    emit('saved')
    return
  }
  if (error.code === '42501') return notify.problem(t('bookings.notAllowed'))
  notify.error(error)
}

/** No row changed: someone else changed or cancelled it first, or the person may not book. */
async function changedOrRefused() {
  if (!op.canBook.value) return notify.problem(t('bookings.notAllowed'))
  notify.problem(t('bookings.changedMeanwhile'))
  open.value = false
  emit('saved')
}

// Cancel (the booking stays in the history and frees the time) and undo.
const cancelDialog = ref(false)
async function setCancelled(value: boolean) {
  if (!props.booking) return
  busy.value = true
  // The server stores the time and the person (vehicle_booking_stamp).
  const { data, error } = await supabase
    .from('vehicle_booking')
    .update({ cancelled_at: value ? new Date().toISOString() : null })
    .eq('id', props.booking.id)
    .eq('updated_at', props.booking.updated_at)
    .select('id')
  busy.value = false
  cancelDialog.value = false
  if (error) return refused(error)
  if (!data || data.length === 0) return changedOrRefused()
  notify.success(value ? t('bookings.cancelled') : t('bookings.restored'))
  open.value = false
  emit('saved')
}

// Trip log (bookings only): km, fuel, notes; by a booker or the driver.
const logEditing = ref(false)
const logKm = ref('')
const logFuel = ref('')
const logNotes = ref('')
const mayLog = computed(() => !!props.booking && canWriteLog(props.booking, user.value?.sub ?? null, op.canBook.value))
const hasLog = computed(() => !!props.booking && (props.booking.log_km !== null || props.booking.log_fuel_litres !== null || !!props.booking.log_notes))
const kmValue = computed(() => parseLogNumber(logKm.value, 100000))
const fuelValue = computed(() => parseLogNumber(logFuel.value, 10000))
const logValid = computed(() => kmValue.value !== undefined && fuelValue.value !== undefined && logNotes.value.length <= BOOKING_NOTES_MAX)
function editLog() {
  const b = props.booking
  logKm.value = b?.log_km?.toString() ?? ''
  logFuel.value = b?.log_fuel_litres?.toString() ?? ''
  logNotes.value = b?.log_notes ?? ''
  logEditing.value = true
}
async function saveLog() {
  if (!props.booking || !logValid.value) return
  busy.value = true
  // The server takes null for "no value" (the generated types say number).
  const { error } = await supabase.rpc('log_vehicle_booking', {
    p_booking_id: props.booking.id,
    p_km: kmValue.value ?? null,
    p_fuel_litres: fuelValue.value ?? null,
    p_notes: logNotes.value,
  } as Database['public']['Functions']['log_vehicle_booking']['Args'])
  busy.value = false
  if (error) {
    if (isLogRefused(error)) return notify.problem(t('bookings.log.refused'))
    if (error.code === '42501') return notify.problem(t('bookings.log.notAllowed'))
    return notify.error(error)
  }
  notify.success(t('bookings.log.saved'))
  logEditing.value = false
  open.value = false
  emit('saved')
}
const numberText = (n: number | null, unit: string) => n === null ? '—' : `${new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(n)} ${unit}`

// Booking fields changed but not saved: the log is written after saving them
// (saving the log closes the dialog).
const fieldsChanged = computed(() => {
  const b = props.booking
  if (!b || !editing.value) return false
  const tz = op.timezone.value
  return vehicleId.value !== b.vehicle_id || startsAt.value !== toLocalInput(b.starts_at, tz) || endsAt.value !== toLocalInput(b.ends_at, tz)
    || purpose.value !== b.purpose || driverId.value !== b.driver_id || contact.value !== (b.contact ?? '')
})

const title = computed(() => {
  if (!props.booking) return kind.value === 'block' ? t('bookings.newBlock') : t('bookings.newBooking')
  if (!editing.value || cancelled.value) return kind.value === 'block' ? t('bookings.block') : t('bookings.booking')
  return kind.value === 'block' ? t('bookings.editBlock') : t('bookings.editBooking')
})
const blockReasons = computed(() => [t('bookings.reasons.inspection'), t('bookings.reasons.check'), t('bookings.reasons.repair'), t('bookings.reasons.tyres')])
</script>

<template>
  <v-dialog v-model="open" max-width="640" scrollable>
    <v-card data-testid="booking-dialog">
      <v-card-title class="text-wrap">{{ title }}</v-card-title>
      <v-card-text>
        <v-alert v-if="cancelled" type="info" variant="tonal" density="compact" class="mb-4" data-testid="booking-cancelled">
          {{ kind === 'block' ? t('bookings.blockIsCancelled') : t('bookings.isCancelled') }}
        </v-alert>

        <!-- Read only: staff without the booking role. -->
        <template v-if="!editing && booking">
          <dl class="booking-facts">
            <dt>{{ t('bookings.vehicle') }}</dt><dd data-testid="booking-vehicle">{{ vehicleName(booking.vehicle_id) }}</dd>
            <dt>{{ t('bookings.when') }}</dt><dd data-testid="booking-span">{{ formatSpan(booking, op.timezone.value) }}</dd>
            <dt>{{ kind === 'block' ? t('bookings.reason') : t('bookings.purpose') }}</dt><dd data-testid="booking-purpose">{{ booking.purpose }}</dd>
            <template v-if="kind === 'booking'">
              <dt>{{ t('bookings.driver') }}</dt><dd>{{ booking.driver_id ? personLabel(booking.driver_id) : t('bookings.noDriver') }}</dd>
            </template>
            <template v-if="booking.contact">
              <dt>{{ t('bookings.contact') }}</dt><dd>{{ booking.contact }}</dd>
            </template>
          </dl>
          <p class="text-caption text-medium-emphasis mt-2">{{ t('bookings.readOnly') }}</p>
        </template>

        <template v-else-if="editing">
          <v-radio-group v-if="!booking" v-model="kind" inline hide-details class="mb-2" data-testid="booking-kind">
            <v-radio value="booking" :label="t('bookings.kindBooking')" />
            <v-radio value="block" :label="t('bookings.kindBlock')" />
          </v-radio-group>
          <p v-if="kind === 'block'" class="text-body-2 text-medium-emphasis mb-3">{{ t('bookings.blockText') }}</p>
          <v-select v-model="vehicleId" :items="vehicleItems" :label="t('bookings.vehicle')" :no-data-text="t('bookings.noVehicles')" :disabled="cancelled" data-testid="booking-vehicle-select" />
          <v-row dense>
            <v-col cols="12" sm="6">
              <v-text-field v-model="startsAt" type="datetime-local" :label="t('bookings.start')" :disabled="cancelled" data-testid="booking-start" />
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field v-model="endsAt" type="datetime-local" :label="t('bookings.end')" :disabled="cancelled" :error-messages="spanError && startsAt && endsAt ? [spanError] : []" data-testid="booking-end" />
            </v-col>
          </v-row>
          <v-alert v-for="c in clashes" :key="c.id" type="warning" variant="tonal" density="compact" class="mb-3" data-testid="booking-clash">
            {{ clashText(c) }}
          </v-alert>
          <v-text-field
            v-model="purpose"
            :label="kind === 'block' ? t('bookings.reason') : t('bookings.purpose')"
            :placeholder="kind === 'block' ? t('bookings.reasonExample') : t('bookings.purposeExample')"
            :maxlength="BOOKING_TEXT_MAX"
            :disabled="cancelled"
            :error-messages="purposeTouched && purposeError ? [purposeError] : []"
            counter
            data-testid="booking-purpose-field"
            @blur="purposeTouched = true"
          />
          <div v-if="kind === 'block' && !cancelled" class="d-flex flex-wrap ga-1 mb-3 mt-n2">
            <v-chip v-for="r in blockReasons" :key="r" size="small" variant="tonal" @click="purpose = r">{{ r }}</v-chip>
          </div>
          <v-select v-if="kind === 'booking'" v-model="driverId" :items="driverItems" :label="t('bookings.driverOptional')" :disabled="cancelled" data-testid="booking-driver" />
          <v-text-field
            v-model="contact"
            :label="t('bookings.contactOptional')"
            :hint="t('bookings.contactHint')"
            :maxlength="BOOKING_TEXT_MAX"
            :disabled="cancelled"
            persistent-hint
            data-testid="booking-contact"
          />
        </template>

        <!-- Trip log, after the trip -->
        <template v-if="booking && kind === 'booking'">
          <v-divider class="my-4" />
          <div class="d-flex align-center mb-2">
            <h3 class="text-subtitle-1 flex-grow-1">{{ t('bookings.log.title') }}</h3>
            <v-btn v-if="mayLog && !logEditing" size="small" variant="tonal" prepend-icon="mdi-pencil" :disabled="fieldsChanged" data-testid="booking-log-edit" @click="editLog">
              {{ hasLog ? t('bookings.log.edit') : t('bookings.log.add') }}
            </v-btn>
          </div>
          <template v-if="logEditing">
            <v-row dense>
              <v-col cols="6">
                <v-text-field v-model="logKm" inputmode="decimal" :label="t('bookings.log.km')" suffix="km" :error-messages="kmValue === undefined ? [t('bookings.log.numberInvalid')] : []" data-testid="booking-log-km" />
              </v-col>
              <v-col cols="6">
                <v-text-field v-model="logFuel" inputmode="decimal" :label="t('bookings.log.fuel')" suffix="L" :error-messages="fuelValue === undefined ? [t('bookings.log.numberInvalid')] : []" data-testid="booking-log-fuel" />
              </v-col>
            </v-row>
            <v-textarea v-model="logNotes" :label="t('bookings.log.notes')" :placeholder="t('bookings.log.notesExample')" :maxlength="BOOKING_NOTES_MAX" rows="2" auto-grow counter data-testid="booking-log-notes" />
            <div class="d-flex justify-end ga-2">
              <v-btn variant="text" @click="logEditing = false">{{ t('common.cancel') }}</v-btn>
              <v-btn color="primary" variant="flat" :loading="busy" :disabled="!logValid" data-testid="booking-log-save" @click="saveLog">{{ t('bookings.log.save') }}</v-btn>
            </div>
          </template>
          <template v-else-if="hasLog">
            <dl class="booking-facts" data-testid="booking-log">
              <dt>{{ t('bookings.log.km') }}</dt><dd>{{ numberText(booking.log_km, 'km') }}</dd>
              <dt>{{ t('bookings.log.fuel') }}</dt><dd>{{ numberText(booking.log_fuel_litres, 'L') }}</dd>
              <template v-if="booking.log_notes">
                <dt>{{ t('bookings.log.notes') }}</dt><dd class="text-pre-wrap">{{ booking.log_notes }}</dd>
              </template>
            </dl>
            <p v-if="booking.logged_at" class="text-caption text-medium-emphasis mt-1">
              {{ t('bookings.log.by', { person: personLabel(booking.logged_by), date: shortDate(dateInTimeZone(new Date(booking.logged_at), op.timezone.value)), time: formatClock(booking.logged_at, op.timezone.value) }) }}
            </p>
          </template>
          <p v-else class="text-body-2 text-medium-emphasis" data-testid="booking-log-empty">
            {{ new Date(booking.starts_at) > new Date() ? t('bookings.log.later') : t('bookings.log.none') }}
          </p>
        </template>
      </v-card-text>
      <v-card-actions class="flex-wrap">
        <template v-if="editing && booking">
          <v-btn v-if="!cancelled" color="error" variant="text" prepend-icon="mdi-calendar-remove" data-testid="booking-cancel" @click="cancelDialog = true">
            {{ kind === 'block' ? t('bookings.cancelBlock') : t('bookings.cancelBooking') }}
          </v-btn>
          <v-btn v-else variant="text" prepend-icon="mdi-undo" :loading="busy" :disabled="clashes.length > 0" data-testid="booking-restore" @click="setCancelled(false)">{{ t('bookings.restore') }}</v-btn>
        </template>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ editing && !cancelled ? t('common.cancel') : t('common.close') }}</v-btn>
        <v-btn v-if="editing && !cancelled" color="primary" variant="flat" :loading="busy" :disabled="!valid || clashes.length > 0 || logEditing" data-testid="booking-save" @click="save">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>

    <ConfirmDialog
      v-model="cancelDialog"
      :title="kind === 'block' ? t('bookings.cancelBlockTitle') : t('bookings.cancelTitle')"
      :text="t('bookings.cancelText')"
      :confirm-label="kind === 'block' ? t('bookings.cancelBlock') : t('bookings.cancelBooking')"
      :busy="busy"
      @confirm="setCancelled(true)"
    />
  </v-dialog>
</template>

<style scoped>
.booking-facts {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 4px 16px;
}
.booking-facts dt {
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.booking-facts dd {
  margin: 0;
}
</style>
