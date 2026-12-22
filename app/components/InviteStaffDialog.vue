<script setup lang="ts">
// Owners add a person by email with a role (invite-staff Edge Function,
// server#32). A new address gets an invitation email (Japanese and English);
// an address that already has a Buspilot account gets the role and, after the
// answer, a short notice by email (server#346, only when the server has SMTP
// set up). The answer is the same for both, so Office cannot tell whether an
// address has an account. Staff then sign in with an email code; there are no passwords.
import { FunctionsHttpError } from '@supabase/supabase-js'
import type { Database } from '~/types/database.types'
import type { StaffRoleKind } from '~/utils/drivers'

const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ invited: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()

const email = ref('')
const role = ref<StaffRoleKind>('driver')
const name = ref('')
const busy = ref(false)
const problem = ref<string | null>(null)

watch(open, (isOpen) => {
  if (!isOpen) return
  email.value = ''
  role.value = 'driver'
  name.value = ''
  problem.value = null
}, { immediate: true })

const roles = computed(() => (['driver', 'editor', 'owner'] as const).map(r => ({
  value: r,
  title: t(`roles.${r}`),
  subtitle: t(`staff.invite.roleHint.${r}`),
})))

const emailRules = [(v: string) => isEmail(v) || t('staff.invite.invalidEmail')]
const nameRules = [(v: string) => {
  const p = displayNameProblem(v)
  return p ? t(`staffName.${p}`, { max: DISPLAY_NAME_MAX }) : true
}]
const valid = computed(() => isEmail(email.value) && !displayNameProblem(name.value))

async function answerOf(error: unknown): Promise<Record<string, unknown> | null> {
  if (error instanceof FunctionsHttpError) {
    try {
      return await error.context.json()
    }
    catch {
      return null
    }
  }
  return null
}

async function invite() {
  const operatorId = op.currentId.value
  if (!operatorId || !valid.value || busy.value) return
  busy.value = true
  problem.value = null
  const { data, error } = await supabase.functions.invoke('invite-staff', {
    body: {
      operator_id: operatorId,
      email: email.value.trim(),
      role: role.value,
      display_name: cleanDisplayName(name.value) || null,
    },
  })
  const outcome = inviteOutcome(error ? await answerOf(error) : data)
  busy.value = false
  if (outcome === 'added') {
    notify.success(t('staff.invite.added', { email: email.value.trim() }))
    open.value = false
    emit('invited')
  }
  else if (outcome === 'alreadyStaff') {
    notify.info(t('staff.invite.alreadyStaff'))
    open.value = false
    emit('invited')
  }
  else {
    problem.value = t(`staff.invite.${outcome}`)
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="480" scrollable>
    <v-card :title="t('staff.invite.title')">
      <v-form @submit.prevent="invite">
        <v-card-text>
          <p class="text-body-2 mb-4">{{ t('staff.invite.text') }}</p>
          <v-text-field
            v-model="email"
            type="email"
            inputmode="email"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            :label="t('staff.invite.email')"
            :rules="emailRules"
            autofocus
            data-testid="invite-email"
          />
          <v-select
            v-model="role"
            :items="roles"
            :label="t('staff.invite.role')"
            :hint="t(`staff.invite.roleHint.${role}`)"
            persistent-hint
            class="mb-2"
            data-testid="invite-role"
          >
            <template #item="{ props: itemProps, item }">
              <v-list-item v-bind="itemProps" :subtitle="item.subtitle" lines="two" />
            </template>
          </v-select>
          <v-text-field
            v-model="name"
            :label="t('staff.invite.name')"
            :hint="t('staff.invite.nameHint')"
            persistent-hint
            :rules="nameRules"
            :counter="DISPLAY_NAME_MAX"
            autocomplete="off"
            data-testid="invite-name"
          />
          <v-alert v-if="problem" type="error" variant="tonal" density="compact" class="mt-4" data-testid="invite-problem">{{ problem }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="open = false">{{ t('common.cancel') }}</v-btn>
          <v-btn type="submit" color="primary" variant="flat" prepend-icon="mdi-email-fast-outline" :loading="busy" :disabled="!valid" data-testid="send-invite">{{ t('staff.invite.send') }}</v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>
</template>
