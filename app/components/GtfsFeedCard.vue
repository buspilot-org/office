<script setup lang="ts">
// The published timetable file (pages/gtfs.vue): its address, its state in
// one sentence and what to fix. Read again when the engine announces a new
// build (counter `feed` of the staff stream), else every minute. The switch and
// the plan are read with it: a colleague may have changed them meanwhile.
import type { Database } from '~/types/database.types'
import { FEED_COLUMNS, FEED_POLL_MS, type FeedProblem, type FeedRow, type FeedSwitch } from '~/utils/gtfsFeed'
import { FALLBACK_MS, FRESH_ENOUGH_MS, SOON_MS } from '~/utils/staffStream'

const props = defineProps<{
  /** The configured base address (utils/gtfsFeed.ts, feedsBase). */
  base: string
  /** When this page last saved the settings: the card then reads again. */
  savedAt: string | null
}>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()

const feed = shallowRef<FeedRow | null>(null)
const publication = shallowRef<FeedSwitch | null>(null)
const inPlan = ref(false)
/** The route of each pattern in the list, for its link. */
const patternRoutes = shallowRef<Map<string, string>>(new Map())
const readAt = ref(0)
let startedAt = 0

const { loading, error, refresh } = useOperatorLoader(async (operatorId, isStale) => {
  startedAt = Date.now()
  const [file, settings, usage] = await Promise.all([
    supabase.from('gtfs_feed').select(FEED_COLUMNS).eq('operator_id', operatorId).maybeSingle(),
    supabase.from('gtfs_publication').select('enabled, feed_code, updated_at').eq('operator_id', operatorId).maybeSingle(),
    supabase.rpc('operator_plan_usage', { p_operator_id: operatorId }),
  ])
  if (isStale()) return
  // One of them unknown: no state rather than a wrong one.
  const err = file.error ?? settings.error ?? usage.error
  if (err) throw err
  const data = file.data
  const plan = parsePlanUsage(usage.data)
  const { errors, hints } = feedProblems(data)
  const ids = [...new Set([...errors, ...hints].filter(p => p.kind.startsWith('pattern-') && p.id).map(p => p.id as string))].slice(0, 100)
  if (ids.length > 0) {
    // Only for the links: without it they lead to the list of routes.
    const rows = await supabase.from('trip_pattern').select('id, route_id').in('id', ids)
    if (isStale()) return
    patternRoutes.value = new Map((rows.data ?? []).map(r => [r.id, r.route_id]))
  }
  feed.value = data
  publication.value = settings.data
  inPlan.value = !plan?.limited || plan.entitlements.gtfs_publishing
  readAt.value = Date.now()
})

const on = computed(() => !!publication.value?.enabled && inPlan.value)
const state = computed(() => feedState(publication.value, inPlan.value, feed.value, readAt.value))
const online = computed(() => on.value && hasFile(feed.value))
const stale = computed(() => feedStale(on.value, feed.value, readAt.value))
const address = computed(() => (publication.value ? feedUrl(props.base, publication.value.feed_code) : ''))
const problems = computed(() => feedProblems(feed.value))
const findings = computed(() => feedFindings(feed.value))
// Our own checks passed, yet the file has an error: nothing staff can fix.
const ours = computed(() => state.value === 'blocked' && findings.value.some(f => f.error))
const since = computed(() => formatDateTime(feed.value?.published_at ?? null, op.timezone.value))
const color = computed(() => ({ 'off': undefined, 'not-in-plan': undefined, 'removing': 'info', 'removing-long': 'warning', 'preparing': 'info', 'updating': 'info', 'online': 'success', 'blocked': 'warning', 'error': 'info' } as const)[state.value])

const sentence = computed(() => {
  if (state.value === 'online') return t('gtfs.feed.state.online', { since: since.value, until: feed.value?.ends_on ?? '' })
  if (state.value === 'blocked' || state.value === 'error') return `${t(`gtfs.feed.state.${state.value}`)} ${online.value ? t('gtfs.feed.earlier', { since: since.value }) : t('gtfs.feed.nothing')}`
  return t(`gtfs.feed.state.${state.value}`)
})

function link(p: FeedProblem): string | undefined {
  if (p.kind.startsWith('pattern-')) return p.id && patternRoutes.value.has(p.id) ? `/routes/${patternRoutes.value.get(p.id)}` : '/routes'
  return ['no-trips', 'no-trips-soon', 'trip-no-japanese-destination'].includes(p.kind) ? '/schedule' : undefined
}
const waiting = computed(() => ['removing', 'preparing', 'updating'].includes(state.value))
const problemText = (p: FeedProblem) => t(`gtfs.feed.problems.${p.kind}`, { name: p.name, n: p.trips })

async function copy() {
  try {
    await navigator.clipboard.writeText(address.value)
    notify.success(t('gtfs.feed.copied'))
  }
  catch {
    notify.info(t('gtfs.feed.copyFailed'))
  }
}

let soon: ReturnType<typeof setTimeout> | undefined
function readIn(ms: number) {
  clearTimeout(soon)
  soon = setTimeout(() => void refresh(), ms)
}
const { live } = useStaffStream((parts, fresh) => {
  // (Re)connected: a build may have been missed, unless just read.
  if (fresh ? Date.now() - startedAt >= FRESH_ENOUGH_MS : parts.includes('feed')) readIn(fresh ? 0 : SOON_MS)
})
function poll() {
  if (document.visibilityState !== 'visible' || !isOnline()) return
  // Nothing published: only a colleague or a new plan can change it.
  const idle = state.value === 'off' || state.value === 'not-in-plan'
  // While something is about to happen also with the stream: an older engine
  // does not announce builds.
  if (Date.now() - startedAt >= (idle || (live.value && !waiting.value) ? FALLBACK_MS : FEED_POLL_MS) - SOON_MS) void refresh()
}
const timer = setInterval(poll, FEED_POLL_MS)
onMounted(() => document.addEventListener('visibilitychange', poll))
onBeforeUnmount(() => {
  clearInterval(timer)
  clearTimeout(soon)
  document.removeEventListener('visibilitychange', poll)
})
// Saved: a file that has to go is gone within seconds.
watch(() => props.savedAt, () => {
  // What was read before is no longer true.
  readAt.value = 0
  void refresh()
  readIn(SOON_MS)
})
</script>

<template>
  <v-card border flat :title="t('gtfs.feed.title')" class="mb-4" data-testid="gtfs-feed">
    <v-card-text>
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3">{{ t('common.loadFailed', { message: error }) }}</v-alert>
      <v-progress-linear v-if="loading && readAt === 0" indeterminate :aria-label="t('gtfs.feed.title')" />
      <template v-if="readAt > 0">
        <v-alert :color="color" variant="tonal" density="compact" role="status" class="mb-3" data-testid="gtfs-feed-state">{{ sentence }}</v-alert>
        <v-alert v-if="stale" type="warning" variant="tonal" density="compact" class="mb-3" data-testid="gtfs-feed-stale">
          {{ t('gtfs.feed.stale') }}
        </v-alert>
        <template v-if="online">
          <v-text-field :model-value="address" readonly hide-details :label="t('gtfs.feed.address')" class="mb-1" data-testid="gtfs-feed-address" @focus="($event.target as HTMLInputElement).select()">
            <template #append-inner>
              <v-btn icon="mdi-content-copy" size="small" variant="text" :aria-label="t('gtfs.feed.copy')" :title="t('gtfs.feed.copy')" data-testid="gtfs-feed-copy" @click="copy" />
            </template>
          </v-text-field>
          <p class="text-body-2 text-medium-emphasis mb-3">{{ t('gtfs.feed.addressHint') }}</p>
        </template>
        <template v-if="on">
          <v-list v-if="state === 'blocked'" density="compact" class="feed-problems" data-testid="gtfs-feed-errors">
            <v-list-item v-for="(p, i) in problems.errors" :key="i" :to="link(p)" prepend-icon="mdi-alert-circle-outline">{{ problemText(p) }}</v-list-item>
            <v-list-item v-if="ours" prepend-icon="mdi-alert-circle-outline">{{ t('gtfs.feed.problems.other') }}</v-list-item>
          </v-list>
          <p v-if="['online', 'updating', 'blocked'].includes(state)" class="text-body-2 mb-3" data-testid="gtfs-feed-delay">{{ t(state === 'blocked' ? 'gtfs.feed.checkedAgain' : 'gtfs.feed.delay') }}</p>
          <v-expansion-panels v-if="problems.hints.length > 0 || findings.length > 0" variant="accordion" elevation="0">
            <v-expansion-panel v-if="problems.hints.length > 0" :title="t('gtfs.feed.hints', { n: problems.hints.length })" data-testid="gtfs-feed-hints">
              <v-expansion-panel-text>
                <v-list density="compact" class="feed-problems">
                  <v-list-item v-for="(p, i) in problems.hints" :key="i" :to="link(p)">{{ p.kind === 'other' ? t('gtfs.feed.otherHint') : problemText(p) }}</v-list-item>
                </v-list>
              </v-expansion-panel-text>
            </v-expansion-panel>
            <v-expansion-panel v-if="findings.length > 0" :title="t('gtfs.feed.details')" data-testid="gtfs-feed-details">
              <v-expansion-panel-text>
                <p class="text-body-2 mb-2">{{ t('gtfs.feed.detailsHint') }}</p>
                <ul class="feed-problems text-caption pl-4" tabindex="0" :aria-label="t('gtfs.feed.details')">
                  <li v-for="(f, i) in findings" :key="i" lang="en">{{ f.text }}</li>
                </ul>
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>
        </template>
      </template>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.feed-problems {
  max-height: 320px;
  overflow-y: auto;
  overflow-wrap: anywhere;
}
.feed-problems :deep(.v-list-item__content) {
  white-space: normal;
}
</style>
