<script setup lang="ts">
const { t } = useI18n()
const notify = useNotify()
const supabase = useSupabaseClient()
const op = useOperator()

// A Buspilot support account is staff nowhere: it sees operators only while
// one has given support access (office#98, server#189). The text waits for
// the check, so support never reads "ask an owner to add you" first; if the
// check fails, the usual text is shown.
const kind = ref<'unknown' | 'support' | 'other'>('unknown')
// While self-service sign-up is open (office#126), anyone else may register
// their operator here instead of waiting for an invitation.
const signUpOpen = ref(false)
onMounted(async () => {
  const [support, open] = await Promise.all([
    supabase.rpc('is_support_account'),
    supabase.rpc('signup_open'),
  ])
  kind.value = !support.error && support.data === true ? 'support' : 'other'
  // Only when both checks answered: a failed support check never shows the form.
  signUpOpen.value = !support.error && support.data === false && !open.error && open.data === true
})

// The new operator: load the memberships again and open Today, where the
// first steps wait.
async function created(operatorId: string) {
  try {
    const { data } = await supabase.auth.getSession()
    const userId = data.session?.user.id
    if (userId) await op.load(userId, true)
    op.select(operatorId)
    await navigateTo('/')
  }
  catch {
    // The operator exists; a fresh load of the app reads it.
    window.location.assign('/')
  }
}

async function signOut() {
  // Ends the person's sessions on all devices. Without an answer nothing
  // ended, so say so and stay here.
  const { error } = await supabase.auth.signOut()
  if (error) return notify.problem(t('auth.signOutFailed'))
  op.reset()
  await navigateTo('/login')
}
</script>

<template>
  <v-container v-if="kind === 'other' && signUpOpen" class="py-8">
    <OperatorSignUp @created="created" />
    <div class="text-center mt-4">
      <v-btn variant="text" @click="signOut">{{ t('auth.signOut') }}</v-btn>
    </div>
  </v-container>
  <EmptyState
    v-else
    icon="mdi-account-lock"
    :title="kind === 'support' ? t('noAccess.supportTitle') : t('noAccess.title')"
    :text="kind === 'unknown' ? undefined : kind === 'support' ? t('noAccess.supportText') : t('noAccess.text')"
  >
    <v-btn variant="tonal" @click="signOut">{{ t('auth.signOut') }}</v-btn>
  </EmptyState>
</template>
