<script setup lang="ts">
// Drivers and assistants: staff with the driver role. A driver starts shifts
// on the vehicles chosen here (driver_vehicle); any staff member can join a
// shift as an assistant, so assistants need no vehicles. Below them, the
// office staff (owners and editors). The list comes from list_staff
// (server#32): owners see emails and who has not used it yet, editors names
// only. Owners invite staff by email (InviteStaffDialog), add drivers who have
// no email address by name (AddDriverDialog, server#393) and remove staff
// (staff_role, RLS: owners only). Each person sets their own name
// (server#202); rows show a short ID that never changes, to tell people
// apart whatever their name. Drivers may get a staff card for shared phones
// (StaffCardDialog and StaffCardMakeDialog, server#391). At the end, the
// phones registered for several drivers (SharedPhonesCard, server#390).
import type { Database } from '~/types/database.types'
import type { StaffMember } from '~/utils/drivers'
import type { CardDriver } from '~/utils/staffCard'
import type { SharedPhone, SharedPhonesState } from '~/utils/sharedPhone'

definePageMeta({ roles: ['owner', 'editor'] })

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()
const staffNames = useStaffNames()

const vehicles = shallowRef<{ id: string, name: string, active: boolean }[]>([])
const assignments = shallowRef<{ user_id: string, vehicle_id: string }[]>([])
// Who may book vehicles besides owners and editors (staff_role.can_book,
// server#156). list_staff does not return it; owners and editors read the
// operator's staff_role rows directly.
const canBook = shallowRef<Map<string, boolean>>(new Map())
const openCrew = shallowRef<{ user_id: string, role: string, shift: { vehicle_name: string, started_at: string } | null }[]>([])

// Shared phones (server#390). Read apart from the staff: a server without
// them, or a failure here, must not keep the staff list from showing.
const sharedPhones = shallowRef<SharedPhone[]>([])
const sharedPhonesState = ref<SharedPhonesState>('loading')
let sharedPhonesRun = 0
let sharedPhonesFor: string | null = null
async function loadSharedPhones(operatorId: string) {
  const mine = ++sharedPhonesRun
  // Another operator: its phones are not the ones shown so far.
  if (sharedPhonesFor !== operatorId) {
    sharedPhonesFor = operatorId
    sharedPhones.value = []
    sharedPhonesState.value = 'loading'
  }
  const { data, error: err } = await supabase.from('shared_phone').select(SHARED_PHONE_COLUMNS).eq('operator_id', operatorId)
  if (mine !== sharedPhonesRun || op.currentId.value !== operatorId) return
  sharedPhones.value = data ?? []
  sharedPhonesState.value = !err ? 'ready' : sharedPhonesMissing(err) ? 'missing' : 'failed'
}
const reloadSharedPhones = () => op.currentId.value ? loadSharedPhones(op.currentId.value) : undefined
// The operator whose staff list is loaded. Without it nobody can be said to have left.
const staffFor = ref<string | null>(null)
// Null for people who have left: list_staff no longer names them.
function staffName(userId: string) {
  if (staffFor.value !== op.currentId.value) return undefined
  return memberOf(userId) ? staffNames.label(userId) : null
}

const readCrew = (operatorId: string) => supabase.from('shift_crew').select('user_id, role, shift!inner(vehicle_name, started_at, ended_at)').eq('operator_id', operatorId).is('left_at', null).is('shift.ended_at', null)

const { cards, state: cardsState, load: loadCards, reload: reloadCards } = useStaffCards()

const reference = useReferenceData()
const { loading, error, reload } = useOperatorLoader(async (operatorId, isStale) => {
  if (staffFor.value !== operatorId) staffFor.value = null
  void loadSharedPhones(operatorId)
  void loadCards(operatorId)
  const [, v, dv, crew, roles] = await Promise.all([
    staffNames.load(operatorId, isStale, { strict: true, pastStaff: false }),
    reference.vehicles(operatorId),
    supabase.from('driver_vehicle').select('user_id, vehicle_id').eq('operator_id', operatorId),
    readCrew(operatorId),
    supabase.from('staff_role').select('user_id, can_book').eq('operator_id', operatorId),
  ])
  if (isStale()) return
  staffFor.value = operatorId
  for (const res of [dv, crew, roles]) if (res.error) throw res.error
  canBook.value = new Map((roles.data ?? []).map(r => [r.user_id, r.can_book]))
  vehicles.value = [...v]
  assignments.value = dv.data ?? []
  openCrew.value = (crew.data ?? []) as unknown as typeof openCrew.value
})

const drivers = computed(() => staffNames.staff.value.filter(s => s.role === 'driver'))
const officeStaff = computed(() => staffNames.staff.value.filter(s => s.role !== 'driver'))
const memberOf = (userId: string) => staffNames.staff.value.find(s => s.user_id === userId) ?? null

const vehiclesOf = (userId: string) => assignments.value.filter(a => a.user_id === userId).map(a => a.vehicle_id)
const vehicleName = (id: string) => vehicles.value.find(v => v.id === id)?.name ?? '—'
const inShift = (userId: string) => openCrew.value.find(c => c.user_id === userId) ?? null

// Vehicles of one driver
const vehicleDialog = ref(false)
const person = ref<{ userId: string, label: string } | null>(null)
function openVehicles(userId: string) {
  person.value = { userId, label: staffNames.label(userId) }
  vehicleDialog.value = true
}

// Staff cards: for the drivers the server lists.
const cardDrivers = computed<CardDriver[]>(() => drivers.value.flatMap((d) => {
  const card = cards.value.get(d.user_id)
  return card ? [{ userId: d.user_id, name: staffNames.label(d.user_id), named: !!d.display_name?.trim(), card, inShift: !!inShift(d.user_id), cardOnly: d.card_only }] : []
}))
// Since the page was opened, a driver may have used the card or started a
// shift, which the dialogs warn about. A failure keeps what is shown.
async function refreshCards() {
  const operatorId = op.currentId.value
  if (!operatorId) return
  void loadCards(operatorId)
  const { data, error: err } = await readCrew(operatorId)
  if (!err && op.currentId.value === operatorId) openCrew.value = (data ?? []) as unknown as typeof openCrew.value
}
const cardDialog = ref(false)
const cardOf = ref<string | null>(null)
const cardDriver = computed(() => cardDrivers.value.find(d => d.userId === cardOf.value) ?? null)
function openCard(userId: string) {
  cardOf.value = userId
  cardDialog.value = true
  void refreshCards()
}
const makeCardsDialog = ref(false)
const makeCardsFor = ref<string[]>([])
function openMakeCards(userIds: string[]) {
  cardDialog.value = false
  makeCardsFor.value = userIds
  makeCardsDialog.value = true
  void refreshCards()
}
const cardLogDialog = ref(false)
watch(op.currentId, () => { cardLogDialog.value = false })

const phoneDialog = ref(false)
const inviteDialog = ref(false)
const addDriverDialog = ref(false)
const driverNames = computed(() => drivers.value.flatMap(d => d.display_name ? [d.display_name] : []))
// A driver without an email address needs a card to sign in, so making it
// comes next.
async function driverAdded(userId: string) {
  const operatorId = op.currentId.value
  await Promise.all([reload(), reloadCards()])
  if (op.currentId.value !== operatorId) return
  if (cardDrivers.value.some(d => d.userId === userId)) openMakeCards([userId])
  else notify.problem(t('staff.addDriver.cardLater'))
}

// Names: each person sets their own (server#202); here only on one's own row.
const nameDialog = ref(false)
const naming = ref<{ userId: string, name: string | null } | null>(null)
const mayRename = (s: StaffMember) => s.is_me
// Owners remove others; nobody removes themselves.
const mayRemove = (s: StaffMember) => op.isOwner.value && !s.is_me
async function openName(s: StaffMember) {
  // The dialog edits one's own name (staff_profile, own row only). Without
  // the current name, saving could clear it by mistake.
  const { data, error: err } = await supabase.from('staff_profile').select('display_name').eq('user_id', s.user_id).maybeSingle()
  if (err) return notify.error(err)
  naming.value = { userId: s.user_id, name: data?.display_name ?? null }
  nameDialog.value = true
}

// Booking role (owners): a coach or teacher with the driver role who books
// the team bus.
const bookingBusy = ref<string | null>(null)
async function setCanBook(userId: string, value: boolean | null) {
  const operatorId = op.currentId.value
  if (!operatorId) return
  bookingBusy.value = userId
  // Shown at once; put back by the reload when the save fails.
  canBook.value = new Map(canBook.value).set(userId, !!value)
  const { data, error: err } = await supabase
    .from('staff_role')
    .update({ can_book: !!value })
    .eq('operator_id', operatorId)
    .eq('user_id', userId)
    .select('user_id, can_book')
  bookingBusy.value = null
  if (err) {
    notify.error(err)
    return reload()
  }
  if (!data || data.length === 0) {
    notify.problem(t('staff.canBookRefused'))
    return reload()
  }
  canBook.value = new Map(canBook.value).set(userId, data[0]!.can_book)
  notify.success(data[0]!.can_book ? t('staff.canBookChanged') : t('staff.canBookRemoved'))
}

// Remove (owners)
const removeDialog = ref(false)
const removing = ref<string | null>(null)
const busy = ref(false)
function askRemove(userId: string) {
  removing.value = userId
  removeDialog.value = true
}
async function remove() {
  const operatorId = op.currentId.value
  if (!removing.value || !operatorId) return
  busy.value = true
  // driver_vehicle rows go with the role (foreign key cascade). The shift log
  // and records stay: they keep the person's id and a copy of the name. The
  // server keeps at least one owner.
  const { data, error: err } = await supabase
    .from('staff_role')
    .delete()
    .eq('operator_id', operatorId)
    .eq('user_id', removing.value)
    .select('user_id')
  busy.value = false
  if (err) {
    // check_violation: the keep-one-owner rule (two owners removing each other).
    notify.error(err.code === '23514' ? { message: t('staff.removeLastOwner') } : err)
    removeDialog.value = false
    await reload()
    return
  }
  if (!data || data.length === 0) return notify.error(t('staff.removeRefused'))
  removeDialog.value = false
  notify.success(t('staff.removed'))
  await reload()
}
</script>

<template>
  <div>
    <PageHeader :title="t('staff.title')" :subtitle="t('staff.subtitle')">
      <v-btn variant="tonal" prepend-icon="mdi-cellphone-link" data-testid="connect-phone" @click="phoneDialog = true">{{ t('vehicles.connectPhone') }}</v-btn>
      <v-btn v-if="op.isOwner.value && cardsState === 'ready'" variant="tonal" prepend-icon="mdi-card-account-details-outline" data-testid="add-driver" @click="addDriverDialog = true">{{ t('staff.addDriver.button') }}</v-btn>
      <v-btn v-if="op.isOwner.value" color="primary" variant="flat" prepend-icon="mdi-account-plus" data-testid="invite-staff" @click="inviteDialog = true">{{ t('staff.invite.button') }}</v-btn>
    </PageHeader>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>

    <v-alert v-if="!op.isOwner.value" type="info" variant="tonal" density="compact" class="mb-4" icon="mdi-account-plus" data-testid="invite-info">
      {{ t('staff.invite.ownersOnly') }}
    </v-alert>

    <p v-if="op.isOwner.value && drivers.length > 0" class="text-body-2 text-medium-emphasis mb-3" data-testid="can-book-hint">{{ t('staff.canBookHint') }}</p>
    <div v-if="cardsState === 'ready' && drivers.length > 0" class="mb-3" data-testid="staff-cards">
      <p class="text-body-2 text-medium-emphasis mb-2">{{ t('staffCards.hint') }}</p>
      <v-btn variant="tonal" size="small" prepend-icon="mdi-card-plus-outline" class="mr-2" data-testid="staff-cards-make" @click="openMakeCards([])">{{ t('staffCards.makeSeveral') }}</v-btn>
      <v-btn variant="text" size="small" prepend-icon="mdi-history" data-testid="staff-cards-log" @click="cardLogDialog = true">{{ t('staffCards.allLog') }}</v-btn>
    </div>
    <v-alert v-else-if="cardsState === 'failed'" type="error" variant="tonal" density="compact" class="mb-3" data-testid="staff-cards-failed">{{ t('staffCards.loadFailed') }}</v-alert>
    <v-card v-if="drivers.length > 0" border flat>
      <v-list lines="three" data-testid="staff-list">
        <template v-for="(d, i) in drivers" :key="d.user_id">
          <v-divider v-if="i > 0" />
          <v-list-item data-testid="staff-row" :data-user-id="d.user_id">
            <template #prepend>
              <v-avatar color="primary" variant="tonal"><v-icon icon="mdi-card-account-details-outline" /></v-avatar>
            </template>
            <v-list-item-title class="font-weight-bold">{{ staffNames.label(d.user_id) }}</v-list-item-title>
            <StaffContact :member="d" />
            <div class="d-flex flex-wrap align-center ga-1 mt-1" data-testid="staff-vehicles">
              <v-chip v-for="vid in vehiclesOf(d.user_id)" :key="vid" size="small" variant="tonal" prepend-icon="mdi-bus">{{ vehicleName(vid) }}</v-chip>
              <span v-if="vehiclesOf(d.user_id).length === 0" class="text-caption text-medium-emphasis">{{ t('staff.assistantOnly') }}</span>
            </div>
            <div v-if="cards.get(d.user_id)" class="d-flex flex-wrap align-center ga-2 mt-1">
              <StaffCardChip :card="cards.get(d.user_id)!" />
              <span v-if="cards.get(d.user_id)!.last_used_at" class="text-caption text-medium-emphasis">{{ t('staffCards.lastUsed') }}: {{ formatDateTime(cards.get(d.user_id)!.last_used_at, op.timezone.value) }}</span>
            </div>
            <v-switch
              v-if="op.isOwner.value && !d.card_only"
              :model-value="canBook.get(d.user_id) ?? false"
              :label="t('staff.canBook')"
              :aria-label="t('staff.canBookFor', { person: staffNames.label(d.user_id) })"
              :loading="bookingBusy === d.user_id"
              :disabled="bookingBusy !== null"
              color="primary"
              density="compact"
              hide-details
              class="mt-1"
              data-testid="staff-can-book"
              @update:model-value="setCanBook(d.user_id, $event)"
            />
            <div v-else-if="canBook.get(d.user_id)" class="mt-1">
              <StatusChip tone="primary" data-testid="staff-can-book-chip">{{ t('staff.canBook') }}</StatusChip>
            </div>
            <div v-if="inShift(d.user_id)" class="mt-1">
              <StatusChip tone="primary" data-testid="staff-in-shift">
                {{ t('staff.inShift', { vehicle: inShift(d.user_id)!.shift?.vehicle_name ?? '', time: formatClock(inShift(d.user_id)!.shift?.started_at ?? new Date(), op.timezone.value) }) }}
              </StatusChip>
            </div>
            <template #append>
              <StaffRowActions :person="staffNames.label(d.user_id)" :can-rename="mayRename(d)" :can-remove="mayRemove(d)" @rename="openName(d)" @remove="askRemove(d.user_id)">
                <v-btn size="small" variant="tonal" prepend-icon="mdi-bus" data-testid="edit-staff-vehicles" @click="openVehicles(d.user_id)">{{ t('staff.vehicles') }}</v-btn>
                <v-btn v-if="cards.get(d.user_id)" size="small" variant="tonal" prepend-icon="mdi-card-account-details-outline" data-testid="edit-staff-card" :aria-label="t('staffCards.buttonFor', { person: staffNames.label(d.user_id) })" @click="openCard(d.user_id)">{{ t('staffCards.button') }}</v-btn>
              </StaffRowActions>
            </template>
          </v-list-item>
        </template>
      </v-list>
    </v-card>
    <EmptyState v-else-if="!loading" icon="mdi-card-account-details-outline" :title="t('staff.empty')" :text="t('staff.emptyText')" />

    <h2 v-if="officeStaff.length > 0" class="text-h6 mt-8 mb-1">{{ t('staff.officeTitle') }}</h2>
    <p v-if="officeStaff.length > 0" class="text-body-2 text-medium-emphasis mb-3">{{ t('staff.officeText') }}</p>
    <v-card v-if="officeStaff.length > 0" border flat>
      <v-list lines="two" data-testid="office-staff-list">
        <template v-for="(s, i) in officeStaff" :key="s.user_id">
          <v-divider v-if="i > 0" />
          <v-list-item data-testid="office-staff-row" :data-user-id="s.user_id">
            <template #prepend>
              <v-avatar color="secondary" variant="tonal"><v-icon :icon="s.role === 'owner' ? 'mdi-account-key' : 'mdi-account-edit'" /></v-avatar>
            </template>
            <v-list-item-title class="font-weight-bold">{{ staffNames.label(s.user_id) }}</v-list-item-title>
            <div class="mt-1"><StatusChip tone="unknown" data-testid="staff-role">{{ t(`roles.${s.role}`) }}</StatusChip></div>
            <StaffContact :member="s" />
            <template #append>
              <StaffRowActions :person="staffNames.label(s.user_id)" :can-rename="mayRename(s)" :can-remove="mayRemove(s)" @rename="openName(s)" @remove="askRemove(s.user_id)" />
            </template>
          </v-list-item>
        </template>
      </v-list>
    </v-card>

    <SharedPhonesCard :phones="sharedPhones" :state="sharedPhonesState" :person-name="staffName" @changed="reloadSharedPhones" />

    <StaffCardDialog v-model="cardDialog" :driver="cardDriver" :name-of="staffNames.label" @make="openMakeCards([$event])" @changed="reloadCards" />
    <StaffCardMakeDialog v-model="makeCardsDialog" :drivers="cardDrivers" :preselected="makeCardsFor" @changed="reloadCards" />
    <v-dialog v-model="cardLogDialog" max-width="560" scrollable>
      <v-card :title="t('staffCards.allLog')" data-testid="staff-cards-all-log">
        <v-card-text>
          <p class="text-body-2 mb-3">{{ t('staffCards.allLogText') }}</p>
          <StaffCardLog v-if="op.currentId.value" :operator-id="op.currentId.value" :name-of="staffNames.label" />
        </v-card-text>
        <v-card-actions><v-spacer /><v-btn variant="text" @click="cardLogDialog = false">{{ t('common.close') }}</v-btn></v-card-actions>
      </v-card>
    </v-dialog>

    <PhoneSetupDialog v-model="phoneDialog" @changed="reloadSharedPhones" />
    <InviteStaffDialog v-model="inviteDialog" @invited="reload" />
    <AddDriverDialog v-model="addDriverDialog" :names="driverNames" @added="driverAdded" @unknown="reload" />
    <StaffNameDialog v-model="nameDialog" :person="naming" @saved="reload" @refused="reload" />
    <StaffVehicleDialog v-model="vehicleDialog" :person="person" :vehicles="vehicles" :assigned="person ? vehiclesOf(person.userId) : []" @saved="reload" />

    <ConfirmDialog
      v-model="removeDialog"
      :title="t('staff.removeTitle', { person: removing ? staffNames.label(removing) : '' })"
      :text="memberOf(removing ?? '')?.role === 'driver' ? t('staff.removeText') : t('staff.removeOfficeText')"
      :confirm-label="t('staff.remove')"
      :busy="busy"
      @confirm="remove"
    >
      <v-card-text v-if="removing && memberOf(removing)?.card_only" class="pt-0" data-testid="remove-card-only">{{ t('staff.removeCardOnly') }}</v-card-text>
      <v-card-text v-if="removing && inShift(removing)" class="pt-0">
        <v-alert type="warning" variant="tonal" density="compact" data-testid="remove-in-shift">{{ t('staff.removeInShift') }}</v-alert>
      </v-card-text>
    </ConfirmDialog>
  </div>
</template>
