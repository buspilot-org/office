<script setup lang="ts">
// Publishing the timetable as GTFS-JP (office#32, server#44), for owners:
// the switch (off by default), licence and contact details, and what would be
// published with what is still missing, in plain words. The routes and stops
// come from the server's own filter (gtfs_export_preview). The file, its
// address and its checks: GtfsFeedCard. Without a public address (setting
// feedsUrl) the page says that nothing is published yet.
import type { Database } from '~/types/database.types'
import type { GtfsLicence } from '~/utils/gtfs'
import type { StopItem } from '~/utils/stopList'

definePageMeta({ roles: ['owner'] })

type Publication = Database['public']['Tables']['gtfs_publication']['Row']
type RouteRow = Database['public']['Tables']['route']['Row']

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()
const reference = useReferenceData()
const base = feedsBase(String(useRuntimeConfig().public.feedsUrl ?? ''))

const saved = shallowRef<Publication | null>(null)
const enabled = ref(false)
const licence = ref<GtfsLicence>('CC-BY-4.0')
const website = ref('')
const corporate = ref('')
const phone = ref('')
const email = ref('')
const inPlan = ref(true)
const routeRows = shallowRef<RouteRow[]>([])
const stopRows = shallowRef<StopItem[]>([])
// Something published that this page could not read: never call it complete.
const partial = ref(false)
const ready = ref(false)
const busy = ref(false)

function fill(row: Publication | null) {
  saved.value = row
  enabled.value = row?.enabled ?? false
  licence.value = GTFS_LICENCES.find(l => l === row?.licence) ?? 'CC-BY-4.0'
  website.value = row?.website ?? ''
  corporate.value = row?.corporate_number ?? ''
  phone.value = row?.phone ?? ''
  email.value = row?.contact_email ?? ''
}

function fareText(kind: string | null, yen: number | null): string {
  if (kind === 'flat') return t('fare.yen', { n: new Intl.NumberFormat(locale.value).format(yen ?? 0) })
  return t(`fare.${FARE_KINDS.find(k => k === kind) ?? 'none'}`)
}

const { loading, error, reload } = useOperatorLoader(async (operatorId, isStale) => {
  ready.value = false
  // Fresh: a colleague may just have entered a fare or a reading.
  forgetReferences(operatorId, ['routes', 'stopsBare'])
  const [publication, preview, usage, allRoutes, allStops] = await Promise.all([
    supabase.from('gtfs_publication').select('*').eq('operator_id', operatorId).maybeSingle(),
    fetchAllPages<{ kind: string, id: string }>((from, to) => supabase.rpc('gtfs_export_preview', { p_operator_id: operatorId }).order('kind').order('id').range(from, to)),
    supabase.rpc('operator_plan_usage', { p_operator_id: operatorId }),
    reference.routes(operatorId),
    cachedStops(supabase, operatorId, { routes: false }),
  ])
  if (isStale()) return
  if (publication.error) throw publication.error
  const plan = parsePlanUsage(usage.data)
  inPlan.value = !plan?.limited || plan.entitlements.gtfs_publishing
  const published = new Set(preview.rows.map(p => p.id))
  routeRows.value = allRoutes.filter(r => published.has(r.id))
  stopRows.value = allStops.stops.filter(s => published.has(s.id))
  partial.value = preview.truncated || routeRows.value.length + stopRows.value.length < published.size
  fill(publication.data)
  ready.value = true
}, { backOnline: 'ifEmpty' })

const routes = computed(() => routeRows.value.map(r => ({ id: r.id, name: text(r.name), fare: fareText(r.fare_kind, r.fare_yen), gaps: routeGaps(r) })))
const stops = computed(() => stopRows.value.map(s => ({ id: s.id, name: text(s.name), gaps: stopGaps(s.name) })))
const operatorNamed = computed(() => hasJapaneseName(op.operator.value?.name))

const checked = computed(() => ({
  website: websiteUrl(website.value),
  corporate: corporateNumber(corporate.value),
  phone: phoneNumber(phone.value),
  email: contactEmail(email.value),
}))
const messages = (key: keyof typeof checked.value) => (checked.value[key] === null ? [t(`gtfs.invalid.${key}`)] : [])
// The file needs a website: without one publishing cannot be switched on.
const websiteMissing = computed(() => enabled.value && checked.value.website === '')
const valid = computed(() => Object.values(checked.value).every(v => v !== null) && !websiteMissing.value)
// Switching off always works.
const switchLocked = computed(() => !inPlan.value && !enabled.value && !saved.value?.enabled)

const stopsWithGaps = computed(() => {
  const collator = new Intl.Collator(locale.value)
  return stops.value.filter(s => s.gaps.length > 0)
    .sort((a, b) => Number(blocksPublishing(b.gaps)) - Number(blocksPublishing(a.gaps)) || collator.compare(a.name, b.name))
})
const blocked = computed(() => !operatorNamed.value || [...routes.value, ...stops.value].some(i => blocksPublishing(i.gaps)))

async function save() {
  const id = op.currentId.value
  if (!id || !valid.value) return
  busy.value = true
  const values = {
    enabled: enabled.value,
    licence: licence.value,
    website: checked.value.website || null,
    corporate_number: checked.value.corporate || null,
    phone: checked.value.phone || null,
    contact_email: checked.value.email || null,
  }
  // The first save makes the row; later ones only change what this page
  // loaded, so another owner's change is not overwritten.
  const { data, error: err } = saved.value
    ? await supabase.from('gtfs_publication').update(values).eq('operator_id', id).eq('updated_at', saved.value.updated_at).select('*').maybeSingle()
    : await supabase.from('gtfs_publication').insert({ operator_id: id, ...values }).select('*').maybeSingle()
  busy.value = false
  if (id !== op.currentId.value) return
  // 23505: another owner made the row since this page loaded.
  if (err && err.code !== '23505') return notify.error(err)
  if (!data) {
    notify.problem(t('settings.conflict'))
    return reload()
  }
  fill(data)
  notify.success(t('common.saved'))
}
</script>

<template>
  <div>
    <PageHeader :title="t('gtfs.title')" />
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-progress-linear v-if="loading && !ready" indeterminate :aria-label="t('gtfs.title')" />
    <template v-if="ready">
      <p class="text-body-1 mb-4" style="max-width: 720px">{{ t('gtfs.intro') }}</p>
      <v-alert v-if="!base" type="info" variant="tonal" class="mb-4" data-testid="gtfs-not-yet">{{ t('gtfs.notYet') }}</v-alert>
      <v-row>
        <v-col cols="12" lg="6">
          <v-card border flat :title="t('gtfs.settings')">
            <v-card-text>
              <v-switch
                v-model="enabled"
                color="primary"
                :label="t('gtfs.enabled')"
                :disabled="switchLocked"
                :hint="!inPlan ? t('gtfs.notInPlan') : t(base ? 'gtfs.enabledHintLive' : 'gtfs.enabledHint')"
                persistent-hint
                class="mb-4"
                data-testid="gtfs-enabled"
              />
              <v-text-field
                v-model="website"
                name="website"
                inputmode="url"
                :label="t('gtfs.website')"
                :hint="t('gtfs.websiteHint')"
                persistent-hint
                :error-messages="websiteMissing ? [t('gtfs.websiteNeeded')] : messages('website')"
                class="mb-3"
              />
              <v-text-field v-model="phone" name="phone" inputmode="tel" :label="t('gtfs.phone')" :hint="t('gtfs.phoneHint')" persistent-hint :error-messages="messages('phone')" class="mb-3" />
              <v-text-field v-model="email" name="email" inputmode="email" :label="t('gtfs.email')" :hint="t('gtfs.emailHint')" persistent-hint :error-messages="messages('email')" class="mb-3" />
              <v-text-field v-model="corporate" name="corporate" inputmode="numeric" :label="t('gtfs.corporate')" :hint="t('gtfs.corporateHint')" persistent-hint :error-messages="messages('corporate')" class="mb-3" />
              <v-radio-group v-model="licence" :label="t('gtfs.licence')" hide-details data-testid="gtfs-licence">
                <v-radio value="CC-BY-4.0" :label="t('gtfs.licences.ccby')" />
                <v-radio value="CC0-1.0" :label="t('gtfs.licences.cc0')" />
              </v-radio-group>
            </v-card-text>
            <v-card-actions>
              <v-spacer />
              <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" data-testid="gtfs-save" @click="save">{{ t('common.save') }}</v-btn>
            </v-card-actions>
          </v-card>
        </v-col>
        <v-col cols="12" lg="6">
          <GtfsFeedCard v-if="base" :base="base" :publication="saved" :in-plan="inPlan" />
          <v-card border flat :title="t('gtfs.content')" data-testid="gtfs-content">
            <v-card-text>
              <p class="text-body-2 mb-3">{{ t('gtfs.privacy') }}</p>
              <v-alert v-if="partial" type="info" variant="tonal" density="compact" class="mb-3" data-testid="gtfs-partial">{{ t('gtfs.partial') }}</v-alert>
              <v-alert v-if="routes.length === 0 && !partial" type="info" variant="tonal" density="compact" data-testid="gtfs-empty">{{ t('gtfs.empty') }}</v-alert>
              <template v-else>
                <v-alert v-if="blocked" type="warning" variant="tonal" density="compact" class="mb-3" data-testid="gtfs-blocked">{{ t('gtfs.blocked') }}</v-alert>
                <v-alert v-else-if="!partial" type="success" variant="tonal" density="compact" class="mb-3" data-testid="gtfs-complete">{{ t('gtfs.complete') }}</v-alert>
                <p v-if="!operatorNamed" class="text-body-2 mb-3" data-testid="gtfs-operator-name">
                  {{ t('gtfs.operatorName') }} <NuxtLink to="/settings">{{ t('nav.settings') }}</NuxtLink>
                </p>
                <div class="text-subtitle-2">{{ t('gtfs.routes', { n: routes.length }) }}</div>
                <v-list density="compact">
                  <v-list-item v-for="r in routes" :key="r.id" :to="`/routes/${r.id}`" :title="r.name" :subtitle="r.fare" data-testid="gtfs-route">
                    <template v-if="r.gaps.length > 0" #append><GapChips :gaps="r.gaps" /></template>
                  </v-list-item>
                </v-list>
                <div class="text-subtitle-2 mt-3">{{ t('gtfs.stops', { n: stops.length }) }}</div>
                <p v-if="stopsWithGaps.length === 0 && !partial" class="text-body-2">{{ t('gtfs.stopsComplete') }}</p>
                <v-list v-else-if="stopsWithGaps.length > 0" density="compact" class="stop-gaps">
                  <v-list-item v-for="s in stopsWithGaps" :key="s.id" :to="{ path: '/stops', query: { stop: s.id } }" :title="s.name" data-testid="gtfs-stop">
                    <template #append><GapChips :gaps="s.gaps" /></template>
                  </v-list-item>
                </v-list>
              </template>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>
  </div>
</template>

<style scoped>
.stop-gaps {
  max-height: 420px;
  overflow-y: auto;
}
</style>
