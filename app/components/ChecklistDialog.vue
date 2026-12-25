<script setup lang="ts">
// Create or edit one checklist: name, moment, vehicles, items. Items are
// drafts (utils/checklist.ts) until saved, all in one step (save_checklist,
// server#32), which refuses when someone else changed the checklist
// meanwhile. Records keep a copy of questions and answers, so editing never
// changes the log.
import { useDisplay } from 'vuetify'
import type { Database } from '~/types/database.types'
import type { ChecklistItemRow, ChecklistMoment, ItemDraft, ItemKind } from '~/utils/checklist'

export interface ChecklistFull {
  id: string
  name: unknown
  moment: ChecklistMoment
  template: string | null
  /** Alcohol check only: short (self-declaration) or full (legal record). */
  template_kind: string | null
  active: boolean
  sort_order: number
  /** As the server wrote it, for save_checklist. */
  updated_at: string
  checklist_item: ChecklistItemRow[]
  checklist_vehicle: { vehicle_id: string }[]
}

const props = defineProps<{
  checklist: ChecklistFull | null
  vehicles: readonly { id: string, name: string }[]
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()
const { smAndDown } = useDisplay()
const text = useText()

const name = ref<I18nText>({})
const moment = ref<ChecklistMoment>('shift_start')
const active = ref(true)
const appliesTo = ref<'all' | 'some'>('all')
const vehicleIds = ref<string[]>([])
const items = ref<ItemDraft[]>([])
const busy = ref(false)
// Fixed per opening, so that a retry after a lost answer is the same save.
const checklistId = ref('')
/** The version the next save builds on; null = not saved yet. */
let version: string | null = null
type SaveArgs = Database['public']['Functions']['save_checklist']['Args']
/** A save without an answer: the server may have it or not. */
let unanswered: SaveArgs | null = null

const isTemplate = computed(() => !!props.checklist?.template)

watch(open, (isOpen) => {
  if (!isOpen) return
  const c = props.checklist
  const langs = op.languages.value
  name.value = i18nFormValue(c?.name ?? {}, langs)
  moment.value = c?.moment ?? 'shift_start'
  active.value = c?.active ?? true
  vehicleIds.value = c?.checklist_vehicle.map(v => v.vehicle_id) ?? []
  appliesTo.value = vehicleIds.value.length > 0 ? 'some' : 'all'
  items.value = [...(c?.checklist_item ?? [])].sort((a, b) => a.position - b.position).map(row => draftFromRow(row, langs))
  checklistId.value = c?.id ?? crypto.randomUUID()
  version = c?.updated_at ?? null
  unanswered = null
}, { immediate: true })

const KIND_ICONS: Record<ItemKind, string> = {
  yes_no: 'mdi-check-circle-outline',
  number: 'mdi-numeric',
  text: 'mdi-text',
  choice: 'mdi-format-list-bulleted',
  photo: 'mdi-camera-outline',
}

function addItem(kind: ItemKind) {
  items.value = [...items.value, newItemDraft(kind, op.languages.value)]
}
function removeItem(i: number) {
  items.value = items.value.filter((_, j) => j !== i)
}
function move(i: number, delta: number) {
  items.value = moveItem(items.value, i, delta)
}
function addOption(d: ItemDraft) {
  d.options = [...d.options, { value: newOptionValue(d.options), label: i18nFormValue({}, op.languages.value) }]
}
function removeOption(d: ItemDraft, value: string) {
  d.options = d.options.filter(o => o.value !== value)
  d.passing = d.passing.filter(v => v !== value)
}
function togglePassing(d: ItemDraft, value: string, on: boolean | null) {
  d.passing = on ? [...new Set([...d.passing, value])] : d.passing.filter(v => v !== value)
}
// Template items with a key are the fields the regulation asks for.
const lockedItem = (d: ItemDraft) => isTemplate.value && !!d.key

const errors = computed(() => items.value.map(draftErrors))
// The server takes at most 100 questions per checklist and 50 choices per question.
const itemsFull = computed(() => items.value.length >= LIST_MAX.itemsPerChecklist)
const optionsFull = (d: ItemDraft) => d.options.length >= LIST_MAX.choicesPerItem
const valid = computed(() =>
  !!cleanI18nText(name.value)
  && items.value.length > 0
  && items.value.length <= LIST_MAX.itemsPerChecklist
  && items.value.every(d => d.kind !== 'choice' || d.options.length <= LIST_MAX.choicesPerItem)
  && errors.value.every(e => e.length === 0)
  && (appliesTo.value === 'all' || vehicleIds.value.length > 0),
)

async function send(args: SaveArgs) {
  const { data, error } = await supabase.rpc('save_checklist', args)
  // An error without a code did not come from the database: no answer.
  unanswered = error && !error.code ? args : null
  if (!error) version = (data as { updated_at: string }).updated_at
  return error
}

async function save() {
  const operatorId = op.currentId.value
  if (!valid.value || !operatorId) return
  busy.value = true
  for (const d of items.value) d.id ??= crypto.randomUUID()
  const startCheck = moment.value === 'shift_start'
  const args: SaveArgs = {
    p_operator_id: operatorId,
    p_id: checklistId.value,
    p_updated_at: version,
    p_name: cleanI18nText(name.value)!,
    p_moment: moment.value,
    p_active: active.value,
    p_items: items.value.map((d) => {
      const { position: _, ...row } = rowFromDraft(d, 0)
      // Regulated template items keep what the server set (the alcohol check
      // blocks at both moments: a failed end check needs someone else to confirm it).
      return { ...row, id: d.id!, blocks_start: lockedItem(d) ? d.blocksStart : row.blocks_start && startCheck }
    }),
    // None = all vehicles.
    p_vehicle_ids: appliesTo.value === 'all' ? [] : [...vehicleIds.value],
  }
  // Settle a save without an answer first: sent again as it was, it is no
  // conflict with itself, and gives the version these changes build on.
  let error = null
  if (unanswered && JSON.stringify(unanswered) !== JSON.stringify(args)) {
    error = await send(unanswered)
    // Refused for another reason than a conflict: it was never saved.
    if (error?.code && error.code !== 'BP409') error = null
  }
  if (!error) error = await send({ ...args, p_updated_at: version })
  busy.value = false
  if (error) {
    if (error.code === 'BP409') notify.problem(t('checklists.changedMeanwhile'))
    else notify.error(error)
    // The page shows what is saved now; what was typed here stays until closed.
    return emit('saved')
  }
  notify.success(t('common.saved'))
  open.value = false
  emit('saved')
}
</script>

<template>
  <v-dialog v-model="open" max-width="760" scrollable :fullscreen="smAndDown">
    <v-card :title="checklist ? t('checklists.edit') : t('checklists.new')" data-testid="checklist-dialog">
      <v-card-text>
        <v-alert v-if="isTemplate" type="info" variant="tonal" density="compact" class="mb-4" icon="mdi-glass-wine" data-testid="alcohol-info">
          {{ t(`checklists.${checklist?.template_kind === 'short' ? 'alcoholInfoShort' : 'alcoholInfo'}${moment === 'shift_start' ? '' : 'End'}`) }}
        </v-alert>
        <I18nTextField v-model="name" :languages="op.languages.value" :label="t('checklists.name')" :maxlength="TEXT_MAX.name" required />
        <v-select
          v-model="moment"
          :items="CHECKLIST_MOMENTS.map(m => ({ value: m, title: t(`moment.${m}`) }))"
          :label="t('checklists.moment')"
          :hint="t(`momentHint.${moment}`)"
          :disabled="isTemplate"
          persistent-hint
          class="mb-3"
          data-testid="checklist-moment"
        />
        <v-radio-group v-model="appliesTo" :label="t('checklists.vehicles')" inline hide-details class="mb-1">
          <v-radio value="all" :label="t('checklists.allVehicles')" />
          <v-radio value="some" :label="t('checklists.someVehicles')" data-testid="some-vehicles" />
        </v-radio-group>
        <div v-if="appliesTo === 'some'" class="d-flex flex-wrap ga-x-4 mb-2">
          <v-checkbox v-for="v in vehicles" :key="v.id" v-model="vehicleIds" :value="v.id" :label="v.name" density="compact" hide-details data-testid="checklist-vehicle" />
          <div v-if="vehicleIds.length === 0" class="text-caption text-error w-100">{{ t('checklists.pickVehicle') }}</div>
        </div>
        <v-switch v-model="active" color="primary" :label="t('checklists.active')" :hint="t('checklists.activeHint')" persistent-hint class="mb-4" />

        <h3 class="text-subtitle-1 font-weight-bold mb-2">{{ t('checklists.items') }}</h3>
        <div v-if="items.length === 0" class="text-body-2 text-medium-emphasis mb-2">{{ t('checklists.noItems') }}</div>

        <v-card v-for="(d, i) in items" :key="d.uid" border flat class="mb-3" data-testid="checklist-item">
          <v-card-item class="pb-0">
            <div class="d-flex align-center ga-2">
              <v-icon :icon="KIND_ICONS[d.kind]" size="small" />
              <span class="text-body-2 font-weight-bold">{{ i + 1 }}. {{ t(`itemKind.${d.kind}`) }}</span>
              <v-spacer />
              <v-btn size="small" variant="text" icon="mdi-arrow-up" :disabled="i === 0" :aria-label="`${t('checklists.moveUp')} (${i + 1})`" @click="move(i, -1)" />
              <v-btn size="small" variant="text" icon="mdi-arrow-down" :disabled="i === items.length - 1" :aria-label="`${t('checklists.moveDown')} (${i + 1})`" @click="move(i, 1)" />
              <v-btn size="small" variant="text" icon="mdi-delete-outline" :disabled="lockedItem(d)" :aria-label="t('common.delete')" data-testid="remove-item" @click="removeItem(i)" />
            </div>
          </v-card-item>
          <v-card-text>
            <I18nTextField v-model="d.label" :languages="op.languages.value" :label="t('checklists.question')" :maxlength="TEXT_MAX.name" :disabled="lockedItem(d)" required />
            <I18nTextField v-model="d.help" :languages="op.languages.value" :label="t('checklists.help')" :maxlength="TEXT_MAX.note" />

            <div v-if="d.kind === 'yes_no'" class="mb-2">
              <div class="text-caption mb-1">{{ t('checklists.passesWhen') }}</div>
              <v-btn-toggle v-model="d.expectYesNo" mandatory density="compact" variant="outlined" divided :disabled="lockedItem(d)" :aria-label="t('checklists.passesWhen')" data-testid="expect-yes-no">
                <v-btn value="any" size="small">{{ t('checklists.anyAnswer') }}</v-btn>
                <v-btn value="yes" size="small">{{ t('common.yes') }}</v-btn>
                <v-btn value="no" size="small">{{ t('common.no') }}</v-btn>
              </v-btn-toggle>
            </div>

            <div v-else-if="d.kind === 'number'" class="d-flex ga-3">
              <v-text-field v-model="d.min" type="number" :label="t('checklists.min')" :disabled="lockedItem(d)" density="compact" data-testid="number-min" />
              <v-text-field v-model="d.max" type="number" :label="t('checklists.max')" :disabled="lockedItem(d)" density="compact" data-testid="number-max" />
            </div>
            <div v-if="errors[i]?.includes('range')" class="text-caption text-error mb-2">{{ t('checklists.rangeInvalid') }}</div>

            <div v-if="d.kind === 'choice'" class="mb-2">
              <div class="text-caption mb-1">{{ t('checklists.options') }}</div>
              <div v-for="o in d.options" :key="o.value" class="d-flex align-start ga-2">
                <I18nTextField v-model="o.label" :languages="op.languages.value" :label="t('checklists.option')" :maxlength="TEXT_MAX.name" :disabled="lockedItem(d)" required class="flex-grow-1" />
                <v-checkbox
                  :model-value="d.passing.includes(o.value)"
                  :label="t('checklists.passes')"
                  :aria-label="`${t('checklists.passes')}: ${text(o.label)}`"
                  :disabled="lockedItem(d)"
                  density="compact"
                  hide-details
                  @update:model-value="v => togglePassing(d, o.value, v)"
                />
                <v-btn size="small" variant="text" icon="mdi-close" :disabled="lockedItem(d) || d.options.length <= 1" :aria-label="t('common.delete')" @click="removeOption(d, o.value)" />
              </div>
              <v-btn size="small" variant="text" prepend-icon="mdi-plus" :disabled="optionsFull(d)" @click="addOption(d)">{{ t('checklists.addOption') }}</v-btn>
              <div v-if="optionsFull(d)" class="text-caption" :class="d.options.length > LIST_MAX.choicesPerItem ? 'text-error' : 'text-medium-emphasis'">{{ d.options.length > LIST_MAX.choicesPerItem ? t('limits.reduce', { limit: t('limits.choicesPerItem', { n: LIST_MAX.choicesPerItem }) }) : t('limits.choicesPerItem', { n: LIST_MAX.choicesPerItem }) }}</div>
            </div>

            <p v-if="d.kind === 'photo'" class="text-body-2 text-medium-emphasis mb-2" data-testid="photo-hint">{{ t('checklists.photoHint') }}</p>

            <div class="d-flex flex-wrap ga-x-6">
              <v-switch v-model="d.required" color="primary" :label="t('checklists.required')" :disabled="lockedItem(d)" density="compact" hide-details />
              <v-switch
                v-if="moment === 'shift_start'"
                v-model="d.blocksStart"
                color="error"
                :label="t('checklists.blocksStart')"
                :disabled="!canFail(d) || lockedItem(d)"
                density="compact"
                hide-details
                data-testid="blocks-start"
              />
            </div>
            <div v-if="moment === 'shift_start' && !canFail(d) && d.kind !== 'text' && d.kind !== 'photo'" class="text-caption text-medium-emphasis">{{ t('checklists.blocksNeedsExpectation') }}</div>
          </v-card-text>
        </v-card>

        <div class="d-flex flex-wrap align-center ga-2">
          <span class="text-body-2">{{ t('checklists.addItem') }}</span>
          <v-btn v-for="k in ITEM_KINDS" :key="k" size="small" variant="tonal" :prepend-icon="KIND_ICONS[k]" :disabled="itemsFull" :data-testid="`add-item-${k}`" @click="addItem(k)">{{ t(`itemKind.${k}`) }}</v-btn>
        </div>
        <p v-if="itemsFull" class="text-caption mt-2" :class="items.length > LIST_MAX.itemsPerChecklist ? 'text-error' : 'text-medium-emphasis'" data-testid="checklist-items-cap">{{ items.length > LIST_MAX.itemsPerChecklist ? t('limits.reduce', { limit: t('limits.perParent.items_per_checklist', { n: LIST_MAX.itemsPerChecklist }) }) : t('limits.perParent.items_per_checklist', { n: LIST_MAX.itemsPerChecklist }) }}</p>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" data-testid="save-checklist" @click="save">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
