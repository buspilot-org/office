<script setup lang="ts">
// Keys of the public API (office#208, server#451), for owners: with one, the
// operator's own systems read trips and send notices. List, make, change,
// replace and end them, and see what they did. The key itself is shown once
// (ApiKeyDialog); here is only its beginning, which is not secret.
import type { Database } from '~/types/database.types'
import type { ApiKey, ApiKeyUsage } from '~/utils/apiKeys'
import type { PlanUsage } from '~/utils/plan'

definePageMeta({ roles: ['owner'] })

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()
const reference = useReferenceData()
const apiUrl = String(useRuntimeConfig().public.publicApiUrl ?? '').trim().replace(/\/+$/, '')

const keys = shallowRef<ApiKey[]>([])
const routes = shallowRef<{ id: string, name: unknown }[]>([])
const plan = shallowRef<PlanUsage | null>(null)
const usage = shallowRef<ApiKeyUsage[]>([])
const now = ref(new Date())
// Never another operator's keys, also while loading or after a failure.
const loadedFor = ref<string | null>(null)
const ready = computed(() => loadedFor.value === op.currentId.value)

const { loading, error, refresh } = useOperatorLoader(async (operatorId, isStale) => {
  const [k, p, u, known] = await Promise.all([
    supabase.rpc('list_api_keys', { p_operator_id: operatorId }),
    supabase.rpc('operator_plan_usage', { p_operator_id: operatorId }),
    supabase.rpc('api_key_usage', { p_operator_id: operatorId, p_days: API_USAGE_DAYS }),
    reference.routes(operatorId),
  ])
  // Another owner just made a route and gave a key access to it: the kept
  // list does not have it yet.
  let r = known
  if (k.data?.some(key => key.route_ids.some(id => !known.some(x => x.id === id)))) {
    forgetReferences(operatorId, ['routes'])
    r = await reference.routes(operatorId)
  }
  if (isStale()) return
  if (k.error) throw k.error
  if (u.error) throw u.error
  now.value = new Date()
  keys.value = k.data ?? []
  usage.value = u.data ?? []
  // Not read: the server still refuses what the plan does not include.
  plan.value = p.error ? null : parsePlanUsage(p.data)
  routes.value = [...r]
  loadedFor.value = operatorId
})

const allowed = computed(() => planHasApi(plan.value))
const working = computed(() => keys.value.filter(keyWorks))
const past = computed(() => keys.value.filter(k => !keyWorks(k)))
const showPast = ref(false)

const dialog = ref(false)
const mode = ref<'make' | 'change' | 'replace'>('make')
const selected = shallowRef<ApiKey | null>(null)
function openDialog(m: typeof mode.value, key: ApiKey | null) {
  mode.value = m
  selected.value = key
  dialog.value = true
}

const ending = shallowRef<ApiKey | null>(null)
const endOpen = computed({ get: () => !!ending.value, set: (v) => { if (!v) ending.value = null } })
const endBusy = ref(false)
async function endKey() {
  const key = ending.value
  if (!key || endBusy.value) return
  endBusy.value = true
  const { error: err } = await supabase.rpc('end_api_key', { p_key_id: key.id })
  endBusy.value = false
  if (err) {
    const problem = apiKeyProblem(err, 'end')
    if (problem) notify.problem(t(problem === 'unknown' ? 'apiKeys.problems.unknownEnd' : `apiKeys.problems.${problem}`))
    else notify.error(err)
  }
  else notify.success(t('apiKeys.endNow.done'))
  ending.value = null
  await refresh()
}

const logKey = shallowRef<ApiKey | null>(null)
const logOpen = ref(false)
function openLog(key: ApiKey | null) {
  logKey.value = key
  logOpen.value = true
}
const days = computed(() => (logKey.value ? usageDays(usage.value, logKey.value.id) : []))
const num = (n: number) => new Intl.NumberFormat(locale.value).format(n)
watch(op.currentId, () => {
  logOpen.value = false
  ending.value = null
  showPast.value = false
})
</script>

<template>
  <div style="max-width: 820px">
    <PageHeader :title="t('apiKeys.title')">
      <v-btn v-if="ready && allowed" color="primary" prepend-icon="mdi-plus" data-testid="api-key-new" @click="openDialog('make', null)">{{ t('apiKeys.make.button') }}</v-btn>
    </PageHeader>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-progress-linear v-if="loading && !ready" indeterminate />

    <template v-if="ready">
      <v-alert v-if="!allowed" type="info" variant="tonal" class="mb-4" data-testid="api-no-plan">{{ t('apiKeys.noPlan') }}</v-alert>
      <template v-else>
        <p class="mb-2">{{ t('apiKeys.intro') }}</p>
        <p v-if="apiUrl" class="text-body-2 mb-4" data-testid="api-address">{{ t('apiKeys.address') }} <span class="text-break font-weight-medium">{{ apiUrl }}</span></p>
        <v-alert v-else type="info" variant="tonal" density="compact" class="mb-4" data-testid="api-not-open">{{ t('apiKeys.notOpen') }}</v-alert>
      </template>

      <ApiKeyCard
        v-for="k in working"
        :key="k.id"
        :api-key="k"
        :routes="routes"
        :allowed="allowed"
        :now="now"
        @change="openDialog('change', k)"
        @replace="openDialog('replace', k)"
        @end="ending = k"
        @log="openLog(k)"
      />
      <EmptyState v-if="working.length === 0 && allowed" icon="mdi-key-variant" :title="t('apiKeys.empty')" />

      <div class="d-flex flex-wrap ga-2 mt-2 mb-3">
        <v-btn v-if="past.length > 0" variant="text" size="small" :prepend-icon="showPast ? 'mdi-chevron-up' : 'mdi-chevron-down'" :aria-expanded="showPast" data-testid="api-keys-past" @click="showPast = !showPast">{{ t('apiKeys.past', { n: past.length }) }}</v-btn>
        <v-btn v-if="keys.length > 0" variant="text" size="small" prepend-icon="mdi-history" data-testid="api-keys-log" @click="openLog(null)">{{ t('apiKeys.log.all') }}</v-btn>
      </div>
      <template v-if="showPast">
        <ApiKeyCard v-for="k in past" :key="k.id" :api-key="k" :routes="routes" :allowed="allowed" :now="now" @log="openLog(k)" />
      </template>
    </template>

    <ApiKeyDialog v-model="dialog" :mode="mode" :api-key="selected" :routes="routes" :api-url="apiUrl" @changed="refresh" />
    <ConfirmDialog
      v-model="endOpen"
      :title="t('apiKeys.endNow.title', { name: ending?.name ?? '' })"
      :text="t('apiKeys.endNow.text')"
      :confirm-label="t('apiKeys.endNow.confirm')"
      :busy="endBusy"
      @confirm="endKey"
    />

    <v-dialog v-model="logOpen" max-width="600" scrollable>
      <v-card data-testid="api-key-log-dialog">
        <v-card-title class="text-wrap">{{ logKey ? t('apiKeys.log.title', { name: logKey.name }) : t('apiKeys.log.all') }}</v-card-title>
        <v-card-text>
          <template v-if="logKey">
            <h3 class="text-subtitle-2 mb-1">{{ t('apiKeys.usage.title', { n: API_USAGE_DAYS }) }}</h3>
            <p v-if="days.length === 0" class="text-body-2 text-medium-emphasis mb-4">{{ t('apiKeys.usage.none') }}</p>
            <table v-else class="usage text-body-2 mb-4" data-testid="api-key-usage">
              <tbody>
                <tr v-for="d in days" :key="d.day">
                  <th scope="row" class="tabular font-weight-regular">{{ d.day }}</th>
                  <td class="usage__bar"><div :style="{ width: `${d.share * 100}%` }" /></td>
                  <td class="tabular text-right">{{ t('apiKeys.usage.times', { n: num(d.requests) }) }}</td>
                </tr>
              </tbody>
            </table>
            <h3 class="text-subtitle-2 mb-1">{{ t('apiKeys.log.what') }}</h3>
          </template>
          <ApiKeyLog v-if="logOpen && op.currentId.value" :key="logKey?.id ?? 'all'" :operator-id="op.currentId.value" :key-id="logKey?.id" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="logOpen = false">{{ t('common.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.usage {
  width: 100%;
  border-collapse: collapse;
}
.usage th,
.usage td {
  padding: 2px 0;
  text-align: left;
  white-space: nowrap;
}
.usage .usage__bar {
  width: 100%;
  padding: 2px 12px;
}
.usage__bar > div {
  height: 8px;
  min-width: 2px;
  border-radius: 4px;
  background: rgb(var(--v-theme-primary));
}
</style>
