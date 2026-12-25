<script setup lang="ts">
// Checklists (server#29): checks staff run in Buspilot Crew at shift
// start, shift end or before each trip, like a pilot's pre-flight checks.
// The built-in alcohol check (アルコールチェック) is created by the server
// (create_alcohol_check_template) as a short self-declaration or the full
// legal record, chosen on this page (server#36); its records are kept
// exactly one year.
import type { Database } from '~/types/database.types'
import type { ChecklistFull } from '~/components/ChecklistDialog.vue'
import type { AlcoholSetting } from '~/utils/alcoholCheck'

definePageMeta({ roles: ['owner', 'editor'] })

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const notify = useNotify()
const text = useText()

const checklists = shallowRef<ChecklistFull[]>([])
const vehicles = shallowRef<{ id: string, name: string }[]>([])
const alcoholSetting = shallowRef<AlcoholSetting>({ kind: 'full', hours: ALCOHOL_HOURS_DEFAULT })
// Set after the first load: the alcohol card then stays mounted through
// reloads, so a choice not saved yet is not lost.
const loaded = ref(false)

const reference = useReferenceData()
const { loading, error, refresh } = useOperatorLoader(async (operatorId, isStale) => {
  const [c, v, o] = await Promise.all([
    supabase
      .from('checklist')
      .select('id, name, moment, template, template_kind, active, sort_order, updated_at, checklist_item(id, key, label, help, kind, required, expected, options, blocks_start, position), checklist_vehicle(vehicle_id)')
      .eq('operator_id', operatorId)
      .order('sort_order')
      .order('created_at'),
    reference.vehicles(operatorId),
    supabase.from('operator').select('alcohol_check_kind, alcohol_check_hours').eq('id', operatorId).single(),
  ])
  if (isStale()) return
  for (const res of [c, o]) if (res.error) throw res.error
  alcoholSetting.value = { kind: asAlcoholKind(o.data?.alcohol_check_kind), hours: o.data?.alcohol_check_hours ?? ALCOHOL_HOURS_DEFAULT }
  loaded.value = true
  checklists.value = (c.data ?? []) as unknown as ChecklistFull[]
  vehicles.value = [...v]
  // The alcohol check setting is edited on the page itself.
}, { backOnline: 'ifEmpty' })

const byMoment = computed(() => CHECKLIST_MOMENTS
  .map(m => ({ moment: m, lists: checklists.value.filter(c => c.moment === m) }))
  .filter(g => g.lists.length > 0))
const missingAlcohol = computed(() => missingAlcoholMoments(checklists.value))
const noAlcohol = computed(() => missingAlcohol.value.length === ALCOHOL_MOMENTS.length)
const vehicleName = (id: string) => vehicles.value.find(v => v.id === id)?.name ?? '—'
const blockingCount = (c: ChecklistFull) => c.checklist_item.filter(i => i.blocks_start).length

// Editor
const dialog = ref(false)
const editing = ref<ChecklistFull | null>(null)
function openDialog(c: ChecklistFull | null) {
  editing.value = c
  dialog.value = true
}

// Delete
const deleteDialog = ref(false)
const deleting = ref<ChecklistFull | null>(null)
const busy = ref(false)
function askDelete(c: ChecklistFull) {
  deleting.value = c
  deleteDialog.value = true
}
async function remove() {
  if (!deleting.value) return
  busy.value = true
  const { error: err } = await supabase.from('checklist').delete().eq('id', deleting.value.id)
  busy.value = false
  if (err) return notify.error(err)
  deleteDialog.value = false
  notify.success(t('common.deleted'))
  await refresh()
}
</script>

<template>
  <div>
    <PageHeader :title="t('checklists.title')" :subtitle="t('checklists.subtitle')">
      <v-btn color="primary" prepend-icon="mdi-plus" data-testid="new-checklist" @click="openDialog(null)">{{ t('checklists.new') }}</v-btn>
    </PageHeader>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>

    <AlcoholCheckCard v-if="loaded && !error" :saved="alcoholSetting" :missing="missingAlcohol.length > 0" :none="noAlcohol" @saved="refresh" />

    <section v-for="g in byMoment" :key="g.moment" class="mb-6">
      <h2 class="text-subtitle-1 font-weight-bold mb-2">{{ t(`moment.${g.moment}`) }}</h2>
      <v-card border flat>
        <v-list lines="three">
          <template v-for="(c, i) in g.lists" :key="c.id">
            <v-divider v-if="i > 0" />
            <v-list-item data-testid="checklist-row" :data-template="c.template ? `${c.template}:${c.template_kind}:${c.moment}` : undefined">
              <v-list-item-title class="font-weight-bold">
                {{ text(c.name) }}
              </v-list-item-title>
              <div class="d-flex flex-wrap align-center ga-1 mt-1">
                <StatusChip v-if="c.template" tone="primary">{{ c.template_kind === 'short' ? t('checklists.alcoholChipShort') : t('checklists.alcoholChip') }}</StatusChip>
                <StatusChip v-if="!c.active" tone="unknown">{{ t('checklists.inactive') }}</StatusChip>
                <span class="text-caption text-medium-emphasis">{{ t('checklists.itemCount', { n: c.checklist_item.length }) }}</span>
                <span v-if="blockingCount(c) > 0" class="text-caption text-error">· {{ t('checklists.blockingCount', { n: blockingCount(c) }) }}</span>
                <span class="text-caption text-medium-emphasis">·
                  {{ c.checklist_vehicle.length === 0 ? t('checklists.allVehicles') : c.checklist_vehicle.map(v => vehicleName(v.vehicle_id)).join(', ') }}
                </span>
              </div>
              <template #append>
                <v-btn size="small" variant="text" icon="mdi-pencil" :disabled="loading" :aria-label="`${t('common.edit')}: ${text(c.name)}`" data-testid="edit-checklist" @click="openDialog(c)" />
                <v-btn size="small" variant="text" icon="mdi-delete-outline" :aria-label="`${t('common.delete')}: ${text(c.name)}`" data-testid="delete-checklist" @click="askDelete(c)" />
              </template>
            </v-list-item>
          </template>
        </v-list>
      </v-card>
    </section>
    <EmptyState v-if="!loading && checklists.length === 0" icon="mdi-clipboard-check-outline" :title="t('checklists.empty')" :text="t('checklists.emptyText')" />

    <ChecklistDialog v-model="dialog" :checklist="editing" :vehicles="vehicles" @saved="refresh" />

    <ConfirmDialog
      v-model="deleteDialog"
      :title="t('checklists.deleteTitle', { name: deleting ? text(deleting.name) : '' })"
      :text="deleting?.template ? t('checklists.deleteAlcoholText') : t('checklists.deleteText')"
      :confirm-label="t('common.delete')"
      :busy="busy"
      @confirm="remove"
    />
  </div>
</template>
