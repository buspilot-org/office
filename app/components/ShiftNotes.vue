<script setup lang="ts">
// What the crew wrote to the office (office#201), with delete. The notes may
// name children: owners, editors and the shift's crew only (the database
// decides), never in an export.
import type { Database } from '~/types/database.types'
import type { ShiftNote } from '~/utils/crewMessages'

defineProps<{
  notes: readonly ShiftNote[]
  name: (userId: string | null) => string
  /** The bus a note is about, where the page does not show it anyway. */
  bus?: (note: ShiftNote) => string | null
}>()
/** `changed`: the note was not there any more; read the list again. */
const emit = defineEmits<{ deleted: [id: string], changed: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()

const deleting = ref<ShiftNote | null>(null)
const deleteOpen = computed({ get: () => !!deleting.value, set: (v) => { if (!v) deleting.value = null } })
const busy = ref(false)
async function remove() {
  const note = deleting.value
  if (!note || busy.value) return
  busy.value = true
  const { data, error } = await supabase.from('shift_note').delete().eq('id', note.id).select('id')
  busy.value = false
  if (error) return notify.error(error)
  deleting.value = null
  // No row: deleted by someone else, or no longer allowed. Say nothing that may not be true.
  if (!data || data.length === 0) return emit('changed')
  emit('deleted', note.id)
  notify.success(t('common.deleted'))
}
</script>

<template>
  <div>
    <v-card v-for="n in notes" :key="n.id" border flat class="mb-2" data-testid="shift-note">
      <v-card-text class="d-flex align-start ga-3 py-2">
        <v-icon icon="mdi-note-text-outline" size="small" class="text-medium-emphasis mt-1" />
        <div class="flex-grow-1" style="min-width: 0">
          <div class="text-body-2 note-body">{{ n.body }}</div>
          <div class="text-caption text-medium-emphasis tabular">
            {{ name(n.user_id) }}<template v-if="bus?.(n)"> · {{ bus(n) }}</template> · {{ formatDateTime(n.written_at, op.timezone.value) }}
          </div>
        </div>
        <v-btn size="small" variant="text" icon="mdi-delete" :aria-label="t('crewNotes.delete')" :title="t('crewNotes.delete')" data-testid="shift-note-delete" @click="deleting = n" />
      </v-card-text>
    </v-card>
    <ConfirmDialog
      v-model="deleteOpen"
      :title="t('crewNotes.deleteTitle')"
      :text="t('crewNotes.deleteText')"
      :confirm-label="t('common.delete')"
      :busy="busy"
      @confirm="remove"
    />
  </div>
</template>

<style scoped>
.note-body {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
