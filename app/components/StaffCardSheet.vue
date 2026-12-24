<script setup lang="ts">
// One A4 sheet of staff cards: ten places of 91 × 55 mm, two columns of
// five, 14 mm from the sides and 11 mm from the top, as on the usual
// pre-cut business card paper. Empty places stay empty (`outline` marks
// them in the preview only).
import type { PrintedCard } from '~/utils/staffCard'

defineProps<{ places: (PrintedCard | null)[], operatorName: string, outline?: boolean }>()
</script>

<template>
  <div class="card-sheet" :class="{ 'card-sheet--outline': outline }" data-testid="staff-card-sheet">
    <div v-for="(card, i) in places" :key="i" class="card-sheet__place">
      <StaffCardFace v-if="card" :name="card.name" :operator-name="operatorName" :card-number="card.cardNumber" :secret="card.secret" />
    </div>
  </div>
</template>

<style scoped>
/* 0.5 mm short of the page: exactly the page height can make browsers add
   an empty page. */
.card-sheet {
  box-sizing: border-box;
  display: grid;
  grid-template-rows: repeat(5, 55mm);
  grid-template-columns: repeat(2, 91mm);
  width: 210mm;
  height: 296.5mm;
  padding: 11mm 14mm 0;
  overflow: hidden;
  background: #fff;
}
.card-sheet--outline .card-sheet__place {
  outline: 0.3mm dashed #9aa3ad;
}
</style>
