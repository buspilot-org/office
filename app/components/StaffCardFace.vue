<script setup lang="ts">
// One staff card (91 × 55 mm) as printed: the driver's name as in the staff
// list, the operator, the card number and the QR code. Always black on white
// and in Japanese. No phone number, no photo, no start code and nothing about
// a PIN: whoever finds a card learns nothing they need to use it.
import { useI18n } from 'vue-i18n'

const props = defineProps<{ name: string, operatorName: string, cardNumber: string, secret: string }>()
const { t } = useI18n()
const ja = (key: string, named: Record<string, unknown> = {}) => t(key, named, { locale: 'ja' })
const qr = computed(() => staffCardQr(props.secret))
</script>

<template>
  <article class="staff-card" lang="ja" data-testid="staff-card">
    <div class="staff-card__text">
      <div class="staff-card__app">Buspilot Crew</div>
      <div class="staff-card__name" data-testid="staff-card-name">{{ name }}</div>
      <div class="staff-card__operator">{{ operatorName }}</div>
      <div class="staff-card__number">{{ ja('staffCards.onCard.number', { number: cardNumber }) }}</div>
      <div class="staff-card__found">{{ ja('staffCards.onCard.found') }}</div>
    </div>
    <svg class="staff-card__qr" :viewBox="`0 0 ${qr.size} ${qr.size}`" shape-rendering="crispEdges" role="img" aria-label="QR" data-testid="staff-card-qr">
      <rect :width="qr.size" :height="qr.size" fill="#fff" />
      <path :d="qr.path" fill="#000" />
    </svg>
  </article>
</template>

<style scoped>
.staff-card {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  width: 91mm;
  height: 55mm;
  padding: 4mm 2.5mm 4mm 5mm;
  gap: 1mm;
  overflow: hidden;
  background: #fff;
  color: #000;
  line-height: 1.3;
}
.staff-card__text {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  min-width: 0;
  height: 100%;
}
.staff-card__app {
  font-size: 2.8mm;
  font-weight: 700;
}
.staff-card__name,
.staff-card__operator {
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
}
.staff-card__name {
  margin-top: 3mm;
  font-size: 5mm;
  font-weight: 700;
  -webkit-line-clamp: 3;
}
.staff-card__operator {
  margin-top: 1.5mm;
  font-size: 3.2mm;
  -webkit-line-clamp: 2;
}
.staff-card__number {
  margin-top: auto;
  font-size: 2.8mm;
}
.staff-card__found {
  margin-top: 0.8mm;
  font-size: 2.1mm;
  word-break: auto-phrase;
}
/* 33 mm with the white margin: the code itself is a good 27 mm wide. */
.staff-card__qr {
  flex: 0 0 33mm;
  width: 33mm;
  height: 33mm;
}
</style>
