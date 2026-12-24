<script setup lang="ts">
import type { Database } from '~/types/database.types'

const { t, locale, locales, setLocale } = useI18n()
const notify = useNotify()
const supabase = useSupabaseClient<Database>()
const user = useSupabaseUser()
const op = useOperator()
const text = useText()
const drawer = ref<boolean | null>(null)

// The signed-in person's display name (staff_profile, own row only), shown
// to others in Office and in the shift log. Loaded when the menu opens.
const myName = ref<string | null>(null)
const myNameLoaded = ref(false)
const nameDialog = ref(false)
// Passkeys (office#12): only where the browser and the project can use them.
const { on: passkeysOn, check: checkPasskeys } = usePasskeysOn()
const passkeyDialog = ref(false)
async function loadMyName(open: boolean) {
  const uid = user.value?.sub
  if (!open || !uid) return
  void checkPasskeys()
  const { data, error } = await supabase.from('staff_profile').select('display_name').eq('user_id', uid).maybeSingle()
  if (error) return
  myName.value = data?.display_name ?? null
  myNameLoaded.value = true
}
// Tell the server this person uses the selected operator: from then on
// other staff there see the person's own name (server#32, seen_at), and the
// office can make a staff card for a driver who has signed in themself once
// (server#391; a sign-in with a card does not count, the server checks that).
watch(() => op.currentId.value, (id) => {
  if (!id) return
  void supabase.rpc('mark_operator_seen', { p_operator_id: id }).then(() => {}, () => {})
  void supabase.rpc('mark_own_sign_in', { p_operator_id: id }).then(() => {}, () => {})
}, { immediate: true })

useOperatorBackOnline()

// Pages with staff names load them again (office#29).
const ownNameBump = useOwnNameSaved()
function ownNameSaved(name: string | null) {
  myName.value = name
  // One's name shows at every operator: no staff list kept anywhere has it.
  forgetReferences(null, ['staff'])
  ownNameBump.value++
}
const me = computed(() => user.value?.sub ? { userId: user.value.sub, name: myName.value } : null)

// No name yet (server#202): each person sets their own, so ask once on
// opening an operator, prefilled with the name the owner suggested when
// inviting (the person's own staff_role row). "Later" stops asking this
// person in this browser session. Not for a Buspilot support account working
// under a grant (not staff, so it has no name to set there). Follows the
// user too: right after signing in it may still be unknown when the
// operator is chosen.
const PROMPT_LATER_KEY = 'buspilot.namePrompt.later'
const promptOpen = ref(false)
const promptPerson = ref<{ userId: string, name: string | null } | null>(null)
let promptCheckedFor: string | null = null
async function askNameIfMissing(operatorId: string | null, uid: string | null) {
  if (!operatorId || !uid || promptCheckedFor === uid || op.supportUntil.value) return
  if (import.meta.client && sessionStorage.getItem(PROMPT_LATER_KEY) === uid) return
  promptCheckedFor = uid
  const { data, error } = await supabase.from('staff_profile').select('display_name').eq('user_id', uid).maybeSingle()
  if (error || data?.display_name) {
    if (data?.display_name) {
      myName.value = data.display_name
      myNameLoaded.value = true
    }
    return
  }
  const suggestion = await supabase.from('staff_role').select('display_name').eq('operator_id', operatorId).eq('user_id', uid).maybeSingle()
  if (user.value?.sub !== uid) return
  promptPerson.value = { userId: uid, name: suggestion.data?.display_name ?? null }
  promptOpen.value = true
}
watch([() => op.currentId.value, () => user.value?.sub ?? null], ([id, uid]) => void askNameIfMissing(id, uid), { immediate: true })
function promptClosed(isOpen: boolean) {
  const uid = promptPerson.value?.userId
  if (!isOpen && !myName.value && uid && import.meta.client) sessionStorage.setItem(PROMPT_LATER_KEY, uid)
}

// Menu entries a layer adds (office#125); none in Office itself.
const appConfig = useAppConfig()
// Pages under a menu entry (/routes/…, /dispatch/week) belong to it.
const { currentRoute } = useRouter()
const path = computed(() => currentRoute.value.path)
const nav = computed(() => navFor(op.role.value, !!op.supportUntil.value, appConfig.office.extraNav))

// Support accounts: an owner may end or renew the grant while Office is open
// (office#96). Re-read on focus and every few minutes; focus re-reads at
// most once a minute (office#119), since switching windows fires it often.
const SUPPORT_FOCUS_GAP_MS = 60_000
let supportReadAt = 0
function refreshSupport() {
  supportReadAt = Date.now()
  void op.refreshSupport().catch(() => {})
}
function refreshSupportOnFocus() {
  if (Date.now() - supportReadAt < SUPPORT_FOCUS_GAP_MS) return
  refreshSupport()
}
let supportTimer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  // The grants were read with the memberships when Office opened.
  supportReadAt = Date.now()
  window.addEventListener('focus', refreshSupportOnFocus)
  // A hidden tab skips the timer; the next focus reads again.
  supportTimer = setInterval(() => {
    if (!document.hidden) refreshSupport()
  }, 5 * 60_000)
})
onBeforeUnmount(() => {
  window.removeEventListener('focus', refreshSupportOnFocus)
  clearInterval(supportTimer)
})

async function signOut() {
  // Ends the person's sessions on all devices. Without an answer nothing
  // ended, so say so and stay here.
  const { error } = await supabase.auth.signOut()
  if (error) return notify.problem(t('auth.signOutFailed'))
  promptCheckedFor = null
  promptOpen.value = false
  op.reset()
  await navigateTo('/login')
}
</script>

<template>
  <v-layout>
  <!-- First, so the bar spans the whole width above the menu and app bar. -->
  <NewVersionBar />
  <OfflineBar />
  <v-navigation-drawer v-model="drawer" :width="232">
    <v-list nav density="comfortable">
      <v-list-item
        v-for="item in nav"
        :key="item.to"
        :to="item.to"
        :prepend-icon="item.icon"
        :title="t(item.label)"
        :exact="item.to === '/'"
        :active="item.to === '/' ? undefined : path === item.to || path.startsWith(`${item.to}/`)"
      />
    </v-list>
    <template #append>
      <div v-if="op.role.value" class="pa-4 text-caption text-medium-emphasis">
        {{ t('roles.signedInAs', { role: t(`roles.${op.role.value}`) }) }}
      </div>
    </template>
  </v-navigation-drawer>

  <v-app-bar flat border="b" density="comfortable">
    <v-app-bar-nav-icon :aria-label="t('nav.menu')" @click="drawer = !drawer" />
    <!-- Symbol, wordmark and the Office badge for every role (office#158;
         the brand board's 管理画面 badge). -->
    <NuxtLink to="/" class="brand-lockup mr-4" aria-label="Buspilot Office">
      <img src="/favicon.svg" alt="" width="28" height="28">
      <span class="brand-wordmark d-none d-sm-inline">Buspilot</span>
      <span class="brand-badge d-none d-md-inline">{{ t('nav.appBadge') }}</span>
    </NuxtLink>
    <OperatorSwitcher />
    <v-spacer />
    <v-menu>
      <template #activator="{ props }">
        <v-btn v-bind="props" variant="text" prepend-icon="mdi-translate" :aria-label="t('nav.language')">
          {{ locale.toUpperCase() }}
        </v-btn>
      </template>
      <v-list density="compact">
        <v-list-item
          v-for="l in locales"
          :key="l.code"
          :active="l.code === locale"
          :title="l.name"
          @click="setLocale(l.code)"
        />
      </v-list>
    </v-menu>
    <v-menu @update:model-value="loadMyName">
      <template #activator="{ props }">
        <v-btn v-bind="props" icon="mdi-account-circle" :aria-label="t('nav.account')" data-testid="account-menu" />
      </template>
      <v-list density="compact">
        <v-list-item :subtitle="user?.email" :title="op.operator.value ? text(op.operator.value.name) : ''" />
        <v-list-item
          prepend-icon="mdi-rename"
          :title="t('staffName.menu')"
          :subtitle="myName ?? (myNameLoaded ? t('staffName.notSet') : t('staffName.loading'))"
          data-testid="my-name"
          @click="nameDialog = true"
        />
        <v-list-item
          v-if="passkeysOn"
          prepend-icon="mdi-key-variant"
          :title="t('passkey.title')"
          :subtitle="t('passkey.menuHint')"
          data-testid="my-passkeys"
          @click="passkeyDialog = true"
        />
        <v-divider />
        <ThemeChoice />
        <v-divider />
        <v-list-item prepend-icon="mdi-logout" :title="t('auth.signOut')" @click="signOut" />
      </v-list>
    </v-menu>
  </v-app-bar>

  <PasskeyDialog v-if="passkeysOn" v-model="passkeyDialog" />
  <StaffNameDialog v-model="nameDialog" :person="me" @saved="ownNameSaved" />
  <StaffNameDialog v-model="promptOpen" :person="promptPerson" prompt @saved="ownNameSaved" @update:model-value="promptClosed" />

  <v-main>
    <v-container fluid class="pa-4 pa-md-6" style="max-width: 1400px">
      <SupportBanner />
      <PageNotices />
      <slot />
    </v-container>
  </v-main>
  </v-layout>
</template>
