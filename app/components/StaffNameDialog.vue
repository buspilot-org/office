<script setup lang="ts">
// Set one's own name (set_staff_display_name), shown at every operator one
// works for. Each person is in charge of their own name; operators don't
// name their staff (server#202). Empty clears it.
// `prompt`: the first-sign-in question (no name yet), with "Later" instead of
// "Cancel"; the name may come prefilled with the suggestion the owner typed
// when inviting.
import type { Database } from '~/types/database.types'

const props = defineProps<{
  person: { userId: string, name: string | null } | null
  prompt?: boolean
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [name: string | null], refused: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const notify = useNotify()

const name = ref('')
const busy = ref(false)

watch(open, (isOpen) => {
  if (isOpen) name.value = props.person?.name ?? ''
}, { immediate: true })

const problem = computed(() => displayNameProblem(name.value))
const rules = [() => {
  const p = problem.value
  return p ? t(`staffName.${p}`, { max: DISPLAY_NAME_MAX }) : true
}]

async function save() {
  if (!props.person || problem.value || busy.value) return
  busy.value = true
  const { data, error } = await supabase.rpc('set_staff_display_name', {
    p_user_id: props.person.userId,
    p_display_name: cleanDisplayName(name.value) || null,
  })
  busy.value = false
  if (error) {
    // 42501: no longer allowed (no longer staff anywhere).
    if (error.code === '42501') {
      notify.error({ message: t('staffName.notAllowed') })
      open.value = false
      emit('refused')
      return
    }
    return notify.error(error)
  }
  notify.success(t('common.saved'))
  // Saved first, so a listener on closing knows the name is set.
  emit('saved', data ?? null)
  open.value = false
}
</script>

<template>
  <v-dialog v-model="open" max-width="440">
    <v-card :title="prompt ? t('staffName.promptTitle') : t('staffName.ownTitle')">
      <v-form @submit.prevent="save">
        <v-card-text>
          <p class="text-body-2 mb-3">{{ prompt ? t('staffName.promptText') : t('staffName.ownText') }}</p>
          <p v-if="prompt && person?.name" class="text-body-2 mb-3" data-testid="staff-name-suggested">{{ t('staffName.suggested') }}</p>
          <v-text-field
            v-model="name"
            :label="t('staffName.label')"
            :hint="t('staffName.hint')"
            persistent-hint
            :rules="rules"
            :counter="DISPLAY_NAME_MAX"
            autocomplete="name"
            autofocus
            data-testid="staff-name-input"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" data-testid="cancel-staff-name" @click="open = false">{{ prompt ? t('staffName.later') : t('common.cancel') }}</v-btn>
          <v-btn type="submit" color="primary" variant="flat" :loading="busy" :disabled="!!problem" data-testid="save-staff-name">{{ t('common.save') }}</v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>
</template>
