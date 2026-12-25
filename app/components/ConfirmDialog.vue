<script setup lang="ts">
/** confirmColor: error (default) for what cannot be undone, primary otherwise. */
defineProps<{ title: string, text?: string, confirmLabel: string, cancelLabel?: string, confirmColor?: 'error' | 'primary', busy?: boolean }>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ confirm: [] }>()
const { t } = useI18n()
</script>

<template>
  <!-- While it works, it stays: going back then would not stop it. -->
  <v-dialog v-model="open" max-width="440" :persistent="busy">
    <v-card>
      <!-- Long titles (a pattern's name in it) wrap instead of being cut off. -->
      <v-card-title class="text-wrap">{{ title }}</v-card-title>
      <v-card-text v-if="text">{{ text }}</v-card-text>
      <slot />
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" :disabled="busy" @click="open = false">{{ cancelLabel ?? t('common.cancel') }}</v-btn>
        <v-btn :color="confirmColor ?? 'error'" variant="flat" :loading="busy" @click="emit('confirm')">{{ confirmLabel }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
