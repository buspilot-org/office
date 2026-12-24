<script setup lang="ts">
// Create or edit a route's name, colour, fare, visibility and whether it is left out of search. Stops and shapes come
// from "record a route" (follow-up) or GTFS import.
import type { Database } from '~/types/database.types'

type RouteRow = Database['public']['Tables']['route']['Row']
type Visibility = Database['public']['Enums']['route_visibility']

const props = defineProps<{ route: RouteRow | null }>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [id: string] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()

const name = ref<I18nText>({})
const shortName = ref('')
const color = ref(DEFAULT_COLOR)
const visibility = ref<Visibility | 'default'>('default')
const active = ref(true)
// Not found in the app's search, whatever the operator chose (server#113).
const hideFromSearch = ref(false)
// For the published timetable (office#32): one fare for the whole route.
const fareKind = ref<FareKind | 'none'>('none')
const fareInput = ref('')
const busy = ref(false)

const nameFields = computed(() => withJapanese(op.languages.value))

watch(open, (isOpen) => {
  if (!isOpen) return
  name.value = i18nFormValue(props.route?.name, nameFields.value)
  shortName.value = props.route?.short_name ?? ''
  color.value = props.route?.color ?? DEFAULT_COLOR
  visibility.value = props.route?.visibility ?? 'default'
  active.value = props.route?.active ?? true
  hideFromSearch.value = props.route?.hide_from_search ?? false
  fareKind.value = FARE_KINDS.find(k => k === props.route?.fare_kind) ?? 'none'
  fareInput.value = props.route?.fare_yen?.toString() ?? ''
}, { immediate: true })

const visibilityItems = computed(() => [
  { value: 'default', title: t('visibility.default', { v: t(`visibility.${op.operator.value?.default_visibility ?? 'invited_eta'}`) }) },
  ...(['public', 'invited_map', 'invited_eta'] as const).map(v => ({ value: v, title: t(`visibility.${v}`) })),
])
const effectiveVisibility = computed(() => (visibility.value === 'default' ? (op.operator.value?.default_visibility ?? 'invited_eta') : visibility.value))
const cleanName = computed(() => cleanI18nText(name.value))
const hex = computed(() => normalizeHex(color.value))
const fareItems = computed(() => (['none', ...FARE_KINDS] as const).map(k => ({ value: k, title: t(`fare.${k}`) })))
const yen = computed(() => (fareKind.value === 'flat' ? fareYen(fareInput.value) : null))
const fareOk = computed(() => fareKind.value !== 'flat' || yen.value !== null)
const valid = computed(() => !!cleanName.value && !!hex.value && fareOk.value)

async function save() {
  if (!valid.value || !op.currentId.value) return
  busy.value = true
  const values = {
    short_name: shortName.value.trim() || null,
    color: hex.value,
    text_color: bestTextColor(hex.value!),
    visibility: visibility.value === 'default' ? null : visibility.value,
    active: active.value,
  }
  // An unchanged name or fare is left out, so one that someone entered since
  // this form was loaded stays.
  const nameChanged = !props.route || !sameName(cleanName.value, cleanI18nText(props.route.name))
  const kind = fareKind.value === 'none' ? null : fareKind.value
  const fareChanged = kind !== (props.route?.fare_kind ?? null) || yen.value !== (props.route?.fare_yen ?? null)
  if (hideFromSearch.value !== (props.route?.hide_from_search ?? false)) Object.assign(values, { hide_from_search: hideFromSearch.value })
  if (fareChanged) Object.assign(values, { fare_kind: kind, fare_yen: yen.value })
  const result = props.route
    ? await supabase.from('route').update(nameChanged ? { ...values, name: cleanName.value! } : values).eq('id', props.route.id).select('id').single()
    : await supabase.from('route').insert({ ...values, name: cleanName.value!, operator_id: op.currentId.value }).select('id').single()
  busy.value = false
  if (result.error) return notify.error(result.error)
  notify.success(t('common.saved'))
  open.value = false
  emit('saved', result.data.id)
}
</script>

<template>
  <v-dialog v-model="open" max-width="560">
    <v-card :title="route ? t('routes.edit') : t('routes.new')">
      <v-card-text>
        <I18nTextField v-model="name" :languages="nameFields" :label="t('routes.name')" :maxlength="TEXT_MAX.longName" required />
        <v-text-field v-model="shortName" :label="t('routes.shortName')" maxlength="12" />
        <div class="d-flex ga-3 align-start">
          <v-text-field v-model="color" :label="t('routes.color')" prefix="#" maxlength="7" style="max-width: 180px" />
          <input
            type="color"
            :value="`#${hex ?? DEFAULT_COLOR}`"
            :aria-label="t('routes.color')"
            style="width: 48px; height: 40px; border: 0; background: none"
            @input="color = ($event.target as HTMLInputElement).value.slice(1).toUpperCase()"
          >
        </div>
        <ContrastCheck :color="color" class="mb-4" />
        <v-select v-model="visibility" :items="visibilityItems" :label="t('routes.visibility')" :hint="t(`visibilityHint.${effectiveVisibility}`)" persistent-hint />
        <!-- Only public routes can be in search. -->
        <v-switch v-if="effectiveVisibility === 'public'" v-model="hideFromSearch" :label="t('routes.hideFromSearch')" :hint="t('routes.hideFromSearchHint')" persistent-hint color="primary" class="mt-2" data-testid="route-hide-from-search" />
        <div class="d-flex ga-3 align-start mt-4">
          <v-select v-model="fareKind" :items="fareItems" :label="t('fare.title')" :hint="t('fare.hint')" persistent-hint data-testid="route-fare" />
          <v-text-field
            v-if="fareKind === 'flat'"
            v-model="fareInput"
            name="fare-yen"
            inputmode="numeric"
            :label="t('fare.amount')"
            :suffix="t('fare.unit')"
            :error-messages="fareInput.trim() && !fareOk ? [t('fare.invalid')] : []"
            style="flex: 0 0 150px"
          />
        </div>
        <v-switch v-model="active" :label="t('routes.active')" color="primary" class="mt-2" />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" @click="save">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
