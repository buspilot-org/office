<script setup lang="ts">
// Make, change or replace a key of the public API (office#208, server#451).
// Making and replacing then show the new key once (ApiKeySecret). It lives
// only in this dialog's memory and is gone when the dialog closes.
import type { Database } from '~/types/database.types'
import type { ApiKey, ApiKeyAction, ApiPermission } from '~/utils/apiKeys'

const props = defineProps<{
  mode: 'make' | 'change' | 'replace'
  /** The key to change or replace. */
  apiKey: ApiKey | null
  routes: readonly { id: string, name: unknown }[]
  apiUrl: string
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()

const name = ref('')
/** Only asked when a key is made, to suggest the routes; not saved. */
const user = ref<'own' | 'other' | null>(null)
const allRoutes = ref<boolean | null>(null)
const routeIds = ref<string[]>([])
const permissions = ref<ApiPermission[]>([])
const hasEnd = ref(true)
const endDate = ref('')
const endOldNow = ref(false)
const now = ref(new Date())
const busy = ref(false)
const secret = ref<string | null>(null)
/** The key step is shown; it stays while the dialog fades out, without the key. */
const made = ref(false)
// Counts openings and calls: an answer for an earlier one is dropped.
let request = 0
const copied = ref(false)
const confirmClose = ref(false)

const zone = computed(() => op.timezone.value)
const today = computed(() => dateInTimeZone(now.value, zone.value))

function reset() {
  request++
  busy.value = false
  secret.value = null
  if (!open.value) return
  made.value = false
  const k = props.mode === 'make' ? null : props.apiKey
  now.value = new Date()
  copied.value = false
  confirmClose.value = false
  name.value = k?.name ?? ''
  user.value = null
  allRoutes.value = k?.all_routes ?? null
  routeIds.value = [...(k?.route_ids ?? [])]
  permissions.value = k ? API_PERMISSIONS.filter(p => k.permissions.includes(p)) : ['trips:read']
  // A new key gets a new end, also one that replaces another.
  const stored = props.mode === 'change' ? k?.expires_at ?? null : null
  hasEnd.value = props.mode !== 'change' || !!stored
  endDate.value = stored ? dateInTimeZone(new Date(stored), zone.value) : suggestedEnd(today.value)
  endOldNow.value = false
}
watch(open, reset, { immediate: true })
watch(op.currentId, () => { open.value = false })
let active = true
onBeforeUnmount(() => {
  active = false
  secret.value = null
})
useLeaveGuard(() => busy.value || !!secret.value)

function chooseUser(who: 'own' | 'other' | null) {
  user.value = who
  allRoutes.value = who === null ? null : who === 'own'
}

const routeItems = computed(() => props.routes.map(r => ({ value: r.id, title: text(r.name) })))
const cleanName = computed(() => cleanKeyName(name.value))
const endError = computed(() => (hasEnd.value ? endProblem(endDate.value ?? '', today.value) : null))
// Its last chosen route was deleted: the key may stay without any.
const mayHaveNoRoute = computed(() => props.mode === 'change' && !!props.apiKey && !props.apiKey.all_routes && props.apiKey.route_ids.length === 0)
const formValid = computed(() => cleanName.value.length > 0 && cleanName.value.length <= KEY_NAME_MAX
  && (props.mode !== 'make' || user.value !== null)
  && allRoutes.value !== null && (allRoutes.value || routeIds.value.length > 0 || mayHaveNoRoute.value)
  && permissions.value.length > 0)
const valid = computed(() => (props.mode === 'replace' || formValid.value) && !endError.value)

const more = computed(() => props.mode === 'change' && !!props.apiKey && givesMore(
  { permissions: props.apiKey.permissions, allRoutes: props.apiKey.all_routes, routeIds: props.apiKey.route_ids },
  { permissions: permissions.value, allRoutes: allRoutes.value === true, routeIds: allRoutes.value ? [] : routeIds.value },
))
const mailNote = computed(() => {
  if (props.mode === 'make') return t('apiKeys.mail.made')
  if (props.mode === 'replace') return t('apiKeys.mail.replaced')
  return more.value ? t('apiKeys.mail.more') : null
})
// The server sends no reminder for an end that is set this close.
const endHint = computed(() => (!hasEnd.value ? '' : t(endDate.value > addDays(today.value, 14) ? 'apiKeys.endHintMail' : 'apiKeys.endHint')))
const oldUntil = computed(() => formatDateTime(oldKeyUntil(props.apiKey?.expires_at ?? null, now.value).toISOString(), zone.value))

function failed(error: { code?: string, hint?: string | null, message: string }, action: ApiKeyAction) {
  const problem = apiKeyProblem(error, action)
  if (!problem) return notify.error(error)
  notify.problem(t(problem === 'unknown' && action === 'change' ? 'apiKeys.problems.unknownChange' : `apiKeys.problems.${problem}`))
  // The form is out of date, or nobody knows what the server did: show the list as it is now.
  if (problem === 'changedMeanwhile' || problem === 'over' || problem === 'notAllowed' || problem === 'unknown') {
    open.value = false
    emit('changed')
  }
}

async function save() {
  const operatorId = op.currentId.value
  if (!operatorId || !valid.value || busy.value) return
  const end = endToSave(hasEnd.value ? endDate.value : null, props.mode === 'change' ? props.apiKey?.expires_at ?? null : null, zone.value)
  const chosen = allRoutes.value ? [] : routeIds.value
  const k = props.apiKey
  const mine = ++request
  busy.value = true
  if (props.mode === 'change') {
    if (k) {
      const { error } = await supabase.rpc('update_api_key', {
        p_key_id: k.id, p_updated_at: k.updated_at, p_name: cleanName.value, p_all_routes: allRoutes.value === true,
        p_route_ids: chosen, p_permissions: permissions.value, p_expires_at: end,
      })
      if (mine !== request) return
      busy.value = false
      if (error) return failed(error, 'change')
      notify.success(t('common.saved'))
      open.value = false
      emit('changed')
    }
    return
  }
  const { data, error } = props.mode === 'replace' && k
    ? await supabase.rpc('replace_api_key', { p_key_id: k.id, p_end_old_now: endOldNow.value, p_expires_at: end ?? undefined })
    : await supabase.rpc('create_api_key', {
        p_operator_id: operatorId, p_name: cleanName.value, p_all_routes: allRoutes.value === true,
        p_route_ids: chosen, p_permissions: permissions.value, p_expires_at: end ?? undefined,
      })
  if (!active) return
  // Closed meanwhile (another operator was chosen): never show the key there.
  if (mine !== request) {
    if (!error) notify.problem(t('apiKeys.problems.unknown'))
    return
  }
  busy.value = false
  if (error) return failed(error, props.mode)
  const answer = newApiKey(data)
  // Never the answer itself: it holds the key.
  if (!answer) return failed({ message: '' }, props.mode)
  secret.value = answer.key
  made.value = true
  emit('changed')
}

function requestClose() {
  // While a call runs, closing would lose the key the server is making.
  if (busy.value) return
  if (secret.value && !copied.value) confirmClose.value = true
  else close()
}
function close() {
  confirmClose.value = false
  secret.value = null
  open.value = false
}
</script>

<template>
  <v-dialog :model-value="open" max-width="640" scrollable persistent @update:model-value="requestClose">
    <v-card data-testid="api-key-dialog">
      <v-card-title class="text-wrap">{{ made ? t('apiKeys.secret.title') : t(`apiKeys.${mode}.title`, { name: apiKey?.name ?? '' }) }}</v-card-title>
      <v-card-text v-if="made">
        <ApiKeySecret v-model:copied="copied" :secret="secret ?? ''" :api-url="apiUrl" />
      </v-card-text>
      <v-card-text v-else>
        <template v-if="mode !== 'replace'">
          <v-text-field v-model="name" :label="t('apiKeys.name')" :hint="t('apiKeys.nameHint')" persistent-hint :maxlength="KEY_NAME_MAX" :counter="KEY_NAME_MAX" autocomplete="off" class="mb-4" data-testid="api-key-name" />

          <template v-if="mode === 'make'">
            <v-radio-group :model-value="user" :label="t('apiKeys.user')" hide-details class="mb-4" data-testid="api-key-user" @update:model-value="chooseUser">
              <v-radio value="own" :label="t('apiKeys.userOwn')" />
              <v-radio value="other" :label="t('apiKeys.userOther')" />
            </v-radio-group>
            <v-alert v-if="user === 'other'" type="info" variant="tonal" density="compact" class="mb-4" data-testid="api-key-other-hint">{{ t('apiKeys.otherHint') }}</v-alert>
          </template>

          <v-radio-group v-model="allRoutes" :label="t('apiKeys.routes')" hide-details class="mb-2" data-testid="api-key-routes">
            <v-radio :value="true" :label="t('apiKeys.allRoutes')" />
            <v-radio :value="false" :label="t('apiKeys.someRoutes')" />
          </v-radio-group>
          <v-autocomplete
            v-if="allRoutes === false"
            v-model="routeIds"
            :items="routeItems"
            :label="t('apiKeys.chooseRoutes')"
            multiple
            chips
            closable-chips
            data-testid="api-key-route-list"
          />

          <fieldset class="permissions mt-4 mb-2">
            <legend class="text-body-2 text-medium-emphasis">{{ t('apiKeys.can') }}</legend>
            <v-checkbox
              v-for="p in API_PERMISSIONS"
              :key="p"
              :model-value="permissions.includes(p)"
              :label="t(`apiKeys.permissions.${permissionKey(p)}`)"
              :disabled="needsTrips(p) && !permissions.includes('trips:read')"
              :hint="p !== 'trips:read' && p !== 'notices:read' ? t(`apiKeys.permissionHints.${permissionKey(p)}`) : undefined"
              :persistent-hint="p !== 'trips:read' && p !== 'notices:read'"
              :hide-details="p === 'trips:read' || p === 'notices:read'"
              density="compact"
              :data-testid="`api-key-can-${permissionKey(p)}`"
              @update:model-value="permissions = withPermission(permissions, p, !!$event)"
            />
          </fieldset>
        </template>

        <template v-else>
          <p class="mb-4">{{ t('apiKeys.replace.text') }}</p>
          <v-radio-group v-model="endOldNow" :label="t('apiKeys.replace.old')" hide-details class="mb-4" data-testid="api-key-old">
            <v-radio :value="false" :label="t('apiKeys.replace.oldLater', { when: oldUntil })" />
            <v-radio :value="true" :label="t('apiKeys.replace.oldNow')" />
          </v-radio-group>
        </template>

        <v-text-field
          v-model="endDate"
          type="date"
          :min="today"
          :max="latestEnd(today)"
          :disabled="!hasEnd"
          :label="t(mode === 'replace' ? 'apiKeys.endNew' : 'apiKeys.end')"
          :hint="endHint"
          persistent-hint
          :error-messages="endError ? [t(`apiKeys.endProblems.${endError}`)] : []"
          class="mt-4"
          data-testid="api-key-end"
        />
        <v-checkbox :model-value="!hasEnd" :label="t('apiKeys.noEnd')" density="compact" hide-details data-testid="api-key-no-end" @update:model-value="hasEnd = !$event" />

        <v-alert v-if="mailNote" type="info" variant="tonal" density="compact" icon="mdi-email-outline" class="mt-4" data-testid="api-key-mail">{{ mailNote }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn v-if="made" color="primary" variant="flat" data-testid="api-key-done" @click="requestClose">{{ t('common.done') }}</v-btn>
        <template v-else>
          <v-btn variant="text" :disabled="busy" @click="close">{{ t('common.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" data-testid="api-key-save" @click="save">{{ t(`apiKeys.${mode}.confirm`) }}</v-btn>
        </template>
      </v-card-actions>
    </v-card>
    <ConfirmDialog
      v-model="confirmClose"
      :title="t('apiKeys.secret.closeTitle')"
      :text="t('apiKeys.secret.closeText')"
      :confirm-label="t('common.close')"
      @confirm="close"
    />
  </v-dialog>
</template>

<style scoped>
.permissions {
  border: 0;
  padding: 0;
}
/* Hints start where their label starts. */
.permissions :deep(.v-input__details) {
  padding-inline-start: 30px;
}
</style>
