<script setup lang="ts">
// Start codes just made: on the screen only, never on a card, and how to
// pass them on safely.
import type { MadeCard } from '~/utils/staffCard'

const props = defineProps<{ codes: { userId: string, name: string, card: MadeCard }[] }>()
const { t } = useI18n()
const op = useOperator()
// Made together, so they end at nearly the same time: the first one counts.
const until = computed(() => {
  const first = props.codes.map(c => c.card.startCodeExpiresAt).sort((a, b) => Date.parse(a) - Date.parse(b))[0]
  return first ? formatDateTime(first, op.timezone.value) : ''
})
</script>

<template>
  <section data-testid="start-codes">
    <h3 class="text-subtitle-1 font-weight-bold mb-1">{{ t('staffCards.codesTitle') }}</h3>
    <p class="text-body-2 mb-2">{{ t('staffCards.codesText', { date: until }) }}</p>
    <v-alert type="info" variant="tonal" density="compact" icon="mdi-phone-return" class="mb-3" data-testid="start-code-how">{{ t('staffCards.codesHow') }}</v-alert>
    <ul class="codes">
      <li v-for="c in codes" :key="c.userId" class="codes__row" data-testid="start-code-row" :data-user-id="c.userId">
        <div class="codes__who">
          <div class="font-weight-bold">{{ c.name }}</div>
          <div class="text-caption text-medium-emphasis">{{ t('staffCards.card', { number: c.card.cardNumber }) }}</div>
        </div>
        <div class="codes__code" data-testid="start-code">{{ spacedCode(c.card.startCode) }}</div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.codes {
  padding: 0;
  margin: 0;
  list-style: none;
}
.codes__row {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 0;
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
.codes__who {
  min-width: 0;
  overflow-wrap: anywhere;
}
.codes__code {
  flex: none;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: 24px;
  font-weight: 700;
}
/* Never on paper, also with the browser's own print command: a card and its
   start code together are all it takes to sign in. */
@media print {
  .codes__code {
    display: none;
  }
}
</style>
