<script setup lang="ts">
// The buttons at the end of a staff row (drivers page, both lists): edit
// name and remove, after any buttons of the row's own (default slot). The
// page decides who may do what.
defineProps<{
  /** The person's label, for the buttons' accessible names. */
  person: string
  canRename: boolean
  canRemove: boolean
}>()
const emit = defineEmits<{ rename: [], remove: [] }>()
const { t } = useI18n()
</script>

<template>
  <div class="d-flex flex-column flex-sm-row ga-1">
    <slot />
    <v-btn v-if="canRename" size="small" variant="text" prepend-icon="mdi-rename" data-testid="rename-staff" :aria-label="t('staffName.buttonFor', { person })" @click="emit('rename')">{{ t('staffName.button') }}</v-btn>
    <v-btn v-if="canRemove" size="small" variant="text" color="error" prepend-icon="mdi-account-remove" data-testid="remove-staff" :aria-label="t('staff.removeFor', { person })" @click="emit('remove')">{{ t('staff.remove') }}</v-btn>
  </div>
</template>
