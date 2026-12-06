<script setup lang="ts">
import type { Database } from '~/types/database.types'

const { t, locale, locales, setLocale } = useI18n()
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
async function loadMyName(open: boolean) {
  const uid = user.value?.sub
  if (!open || !uid) return
  const { data, error } = await supabase.from('staff_profile').select('display_name').eq('user_id', uid).maybeSingle()
  if (error) return
  myName.value = data?.display_name ?? null
  myNameLoaded.value = true
}
// Tell the server this person uses the selected operator: from then on
// other staff there see the person's own name (server#32, seen_at).
watch(() => op.currentId.value, (id) => {
  if (id) void supabase.rpc('mark_operator_seen', { p_operator_id: id }).then(() => {}, () => {})
}, { immediate: true })

// Pages with staff names load them again (office#29).
const ownNameBump = useOwnNameSaved()
function ownNameSaved(name: string | null) {
  myName.value = name
  ownNameBump.value++
}
const me = computed(() => user.value?.sub ? { userId: user.value.sub, name: myName.value, isMe: true } : null)

const nav = computed(() => navFor(op.role.value, !!op.supportUntil.value))

// Support accounts: an owner may end or renew the grant while Office is open
// (office#96). Re-read on focus and every few minutes.
function refreshSupport() {
  void op.refreshSupport().catch(() => {})
}
let supportTimer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  window.addEventListener('focus', refreshSupport)
  supportTimer = setInterval(refreshSupport, 5 * 60_000)
})
onBeforeUnmount(() => {
  window.removeEventListener('focus', refreshSupport)
  clearInterval(supportTimer)
})

async function signOut() {
  await supabase.auth.signOut()
  op.reset()
  await navigateTo('/login')
}
</script>

<template>
  <v-layout>
  <!-- First, so the bar spans the whole width above the menu and app bar. -->
  <NewVersionBar />
  <v-navigation-drawer v-model="drawer" :width="232">
    <v-list nav density="comfortable">
      <v-list-item
        v-for="item in nav"
        :key="item.to"
        :to="item.to"
        :prepend-icon="item.icon"
        :title="t(item.label)"
        :exact="item.to === '/'"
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
    <!-- Symbol, wordmark and the 管理画面 badge (brand Web board). -->
    <NuxtLink to="/" class="brand-lockup mr-4" aria-label="Buspilot">
      <img src="/favicon.svg" alt="" width="28" height="28">
      <span class="brand-wordmark d-none d-sm-inline">Buspilot</span>
      <span class="brand-badge d-none d-md-inline">{{ t('nav.adminBadge') }}</span>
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
        <v-divider />
        <ThemeChoice />
        <v-divider />
        <v-list-item prepend-icon="mdi-logout" :title="t('auth.signOut')" @click="signOut" />
      </v-list>
    </v-menu>
  </v-app-bar>

  <StaffNameDialog v-model="nameDialog" :person="me" @saved="ownNameSaved" />

  <v-main>
    <v-container fluid class="pa-4 pa-md-6" style="max-width: 1400px">
      <SupportBanner />
      <slot />
    </v-container>
  </v-main>
  </v-layout>
</template>
