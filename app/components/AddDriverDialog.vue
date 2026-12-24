<script setup lang="ts">
// Owners add a driver who has no email address, by name only (add-driver Edge
// Function, server#393). Such a driver signs in only with a staff card on a
// shared phone, so the Drivers page goes on to making the card (`added`).
// `unknown`: no clear answer, the driver may be in the list now.
import { FunctionsHttpError } from '@supabase/supabase-js'
import type { Database } from '~/types/database.types'

const open = defineModel<boolean>({ required: true })
/** The names in the list: the same one twice is possible, but only on purpose. */
const { names = [] } = defineProps<{ names?: string[] }>()
const emit = defineEmits<{ added: [userId: string], unknown: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()

const name = ref('')
const busy = ref(false)
const problem = ref<string | null>(null)

watch(open, (isOpen) => {
  if (!isOpen) return
  name.value = ''
  problem.value = null
}, { immediate: true })
// The form was for the operator chosen before.
watch(op.currentId, () => { open.value = false })

const nameRules = [(v: string) => {
  const p = displayNameProblem(v ?? '')
  if (p) return t(`staffName.${p}`, { max: DISPLAY_NAME_MAX })
  return cleanDisplayName(v ?? '') !== '' || t('staff.addDriver.nameNeeded')
}]
const valid = computed(() => cleanDisplayName(name.value) !== '' && !displayNameProblem(name.value))

const known = computed(() => names.includes(cleanDisplayName(name.value)))

async function add() {
  const operatorId = op.currentId.value
  if (!operatorId || !valid.value || busy.value) return
  const displayName = cleanDisplayName(name.value)
  busy.value = true
  problem.value = null
  let answer: Record<string, unknown> | null = null
  let httpStatus: number | undefined
  try {
    const { data, error } = await supabase.functions.invoke('add-driver', {
      body: { operator_id: operatorId, display_name: displayName },
    })
    if (error instanceof FunctionsHttpError) httpStatus = error.context.status
    answer = error ? await functionAnswer(error) : data
  }
  catch {
    // No answer: unknown, below.
  }
  busy.value = false
  const outcome = addDriverOutcome(answer, httpStatus)
  if ('userId' in outcome) {
    notify.success(t('staff.addDriver.added', { name: displayName }))
    if (op.currentId.value !== operatorId) return
    open.value = false
    emit('added', outcome.userId)
    return
  }
  // Another operator by now: this answer is not about its form.
  if (op.currentId.value !== operatorId) return
  problem.value = t(`staff.addDriver.${outcome.problem}`)
  if (outcome.problem === 'unknown') emit('unknown')
}
</script>

<template>
  <v-dialog v-model="open" max-width="480" scrollable :persistent="busy">
    <v-card data-testid="add-driver-dialog">
      <v-card-title class="text-wrap">{{ t('staff.addDriver.title') }}</v-card-title>
      <v-form @submit.prevent="add">
        <v-card-text>
          <p class="text-body-2 mb-4">{{ t('staff.addDriver.text') }}</p>
          <v-alert type="info" variant="tonal" density="compact" class="mb-4" data-testid="add-driver-only">{{ t('staff.addDriver.only') }}</v-alert>
          <v-text-field
            v-model="name"
            :label="t('staff.addDriver.name')"
            :hint="t('staff.addDriver.nameHint')"
            persistent-hint
            :rules="nameRules"
            validate-on="input lazy"
            :counter="DISPLAY_NAME_MAX"
            autocomplete="off"
            autofocus
            data-testid="add-driver-name"
          />
          <v-alert v-if="problem" type="error" variant="tonal" density="compact" class="mt-4" data-testid="add-driver-problem">{{ problem }}</v-alert>
          <v-alert v-if="known && !busy" type="warning" variant="tonal" density="compact" class="mt-4" data-testid="add-driver-known">{{ t('staff.addDriver.known') }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" :disabled="busy" @click="open = false">{{ t('common.cancel') }}</v-btn>
          <v-btn type="submit" color="primary" variant="flat" :loading="busy" :disabled="!valid" data-testid="add-driver-save">{{ known && !busy ? t('staff.addDriver.addAnother') : t('staff.addDriver.add') }}</v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>
</template>
