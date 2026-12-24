<script setup lang="ts">
// Notices to the crew (office#200, server#425): write to everyone or one
// person, see who has read them, withdraw one. Buspilot Crew shows them at
// check-in and under "Notices from the office", never while driving; the
// phone's notification only says that one came. Owners and editors.
import type { Database } from '~/types/database.types'
import type { CrewNotice } from '~/utils/crewMessages'
import { FRESH_ENOUGH_MS, SOON_MS } from '~/utils/staffStream'

definePageMeta({ roles: ['owner', 'editor'] })

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()
const staffNames = useStaffNames()

const PAGE = 50
const notices = shallowRef<CrewNotice[]>([])
const more = ref(false)
const staffLoaded = ref(false)
let shownFor: string | null = null
let lastReadAt = 0

const ALL = 'all'
const body = ref('')
const recipient = ref(ALL)

function noticePage(operatorId: string, size: number) {
  // One more than asked for tells whether older ones are left.
  return supabase.from('crew_notice').select(NOTICE_COLUMNS)
    .eq('operator_id', operatorId)
    .order('created_at', { ascending: false })
    .order('id')
    .limit(size + 1)
}
const size = ref(PAGE)
const { loading, error, refresh } = useOperatorLoader(async (operatorId, isStale) => {
  if (shownFor !== operatorId) {
    // Another operator: nothing typed for the one before may go to its crew.
    shownFor = operatorId
    notices.value = []
    more.value = false
    size.value = PAGE
    body.value = ''
    recipient.value = ALL
    staffLoaded.value = false
  }
  lastReadAt = Date.now()
  const [list, staffRead] = await Promise.all([
    noticePage(operatorId, size.value),
    staffNames.load(operatorId, isStale, { strict: true, pastStaff: false }),
  ])
  if (isStale()) return
  if (list.error) throw list.error
  const rows = list.data as unknown as CrewNotice[]
  notices.value = rows.slice(0, size.value)
  more.value = rows.length > size.value
  staffLoaded.value ||= staffRead
})
function showOlder() {
  size.value += PAGE
  return refresh()
}

// The engine says when a notice was read (server#286).
let soon: ReturnType<typeof setTimeout> | undefined
useStaffStream((parts, fresh) => {
  if (fresh ? Date.now() - lastReadAt < FRESH_ENOUGH_MS : !parts.includes('messages')) return
  clearTimeout(soon)
  soon = setTimeout(() => void refresh(), SOON_MS)
})
onBeforeUnmount(() => clearTimeout(soon))

// Write one
const recipients = computed(() => [
  { value: ALL, title: t('notices.everyone') },
  ...[...staffNames.staff.value]
    .filter(s => !s.is_me)
    .sort((a, b) => Number(b.role === 'driver') - Number(a.role === 'driver'))
    .map(s => ({ value: s.user_id, title: staffNames.label(s.user_id) })),
])
const valid = computed(() => body.value.trim().length > 0 && body.value.trim().length <= NOTICE_MAX)
const busy = ref(false)
async function send() {
  const operatorId = op.currentId.value
  if (!operatorId || !valid.value || busy.value) return
  busy.value = true
  const { error: err } = await supabase.from('crew_notice').insert({
    operator_id: operatorId,
    user_id: recipient.value === ALL ? null : recipient.value,
    body: body.value.trim(),
  })
  busy.value = false
  if (op.currentId.value !== operatorId) return
  if (err) notify.error(err)
  else {
    body.value = ''
    recipient.value = ALL
    notify.success(t('notices.sent'))
  }
  // Also after a failure: when only the answer was lost, the list shows the notice, so nobody sends it twice.
  await refresh()
}

// Withdraw one
const withdrawing = ref<CrewNotice | null>(null)
const withdrawOpen = computed({ get: () => !!withdrawing.value, set: (v) => { if (!v) withdrawing.value = null } })
const withdrawBusy = ref(false)
async function withdraw() {
  const n = withdrawing.value
  if (!n || withdrawBusy.value) return
  withdrawBusy.value = true
  // The database takes its own time.
  const { data, error: err } = await supabase.from('crew_notice').update({ withdrawn_at: new Date().toISOString() }).eq('id', n.id).select('id')
  withdrawBusy.value = false
  if (err) return notify.error(err)
  withdrawing.value = null
  // No row: gone meanwhile, or no longer allowed. Say nothing that may not be true.
  if (data && data.length > 0) notify.success(t('notices.withdrawnNotice'))
  await refresh()
}

function readText(n: CrewNotice): string {
  if (n.reads.length === 0) return t('notices.readByNone')
  return n.user_id ? t('notices.read') : t('notices.readBy', { names: n.reads.map(r => staffNames.label(r.user_id)).join(t('notices.nameSeparator')) })
}
</script>

<template>
  <div>
    <PageHeader :title="t('notices.title')" :subtitle="t('notices.subtitle')">
      <v-btn variant="text" prepend-icon="mdi-refresh" :loading="loading" @click="refresh">{{ t('common.refresh') }}</v-btn>
    </PageHeader>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>

    <v-card border flat class="mb-6" :title="t('notices.new')" style="max-width: 720px">
      <v-card-text>
        <v-autocomplete
          v-model="recipient"
          :items="recipients"
          :label="t('notices.to')"
          :disabled="!staffLoaded || busy"
          auto-select-first
          data-testid="notice-to"
        />
        <v-textarea
          v-model="body"
          name="notice-body"
          :label="t('notices.body')"
          :counter="NOTICE_MAX"
          :maxlength="NOTICE_MAX"
          :disabled="busy"
          rows="3"
          auto-grow
        />
        <p class="text-body-2 text-medium-emphasis mt-2" data-testid="notice-hint">{{ t('notices.hint') }}</p>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn color="primary" variant="flat" prepend-icon="mdi-send" :loading="busy" :disabled="!valid || !recipient" data-testid="notice-send" @click="send">{{ t('notices.send') }}</v-btn>
      </v-card-actions>
    </v-card>

    <h2 class="text-subtitle-1 mb-2">{{ t('notices.sentTitle') }}</h2>
    <v-card v-for="n in notices" :key="n.id" border flat class="mb-2" style="max-width: 720px" data-testid="notice">
      <v-card-text class="d-flex align-start ga-3 py-3">
        <div class="flex-grow-1" style="min-width: 0">
          <div class="d-flex flex-wrap align-center ga-2 mb-1 text-caption text-medium-emphasis">
            <span class="tabular">{{ formatDateTime(n.created_at, op.timezone.value) }}</span>
            <span data-testid="notice-recipient">{{ t('notices.toLine', { name: n.user_id ? staffNames.label(n.user_id) : t('notices.everyone') }) }}</span>
            <span v-if="n.created_by">{{ t('notices.fromLine', { name: staffNames.label(n.created_by) }) }}</span>
            <v-chip v-if="n.withdrawn_at" size="x-small" variant="tonal" data-testid="notice-withdrawn">{{ t('notices.withdrawn') }}</v-chip>
          </div>
          <div class="text-body-2 notice-body">{{ n.body }}</div>
          <div class="text-caption text-medium-emphasis mt-1" data-testid="notice-reads">{{ readText(n) }}</div>
        </div>
        <v-btn v-if="!n.withdrawn_at" size="small" variant="text" data-testid="notice-withdraw" @click="withdrawing = n">{{ t('notices.withdraw') }}</v-btn>
      </v-card-text>
    </v-card>
    <EmptyState v-if="!loading && !error && notices.length === 0" icon="mdi-email-outline" :title="t('notices.empty')" />
    <v-btn v-if="more" variant="text" prepend-icon="mdi-chevron-down" :loading="loading" data-testid="notices-more" @click="showOlder">{{ t('notices.older') }}</v-btn>

    <ConfirmDialog
      v-model="withdrawOpen"
      :title="t('notices.withdrawTitle')"
      :text="t('notices.withdrawText')"
      :confirm-label="t('notices.withdraw')"
      confirm-color="primary"
      :busy="withdrawBusy"
      @confirm="withdraw"
    />
  </div>
</template>

<style scoped>
.notice-body {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
