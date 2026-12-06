<script setup lang="ts">
// Under a staff member's name: their email (owners only; list_staff sends it
// to nobody else) and, for owners, whether they have used this operator yet
// (for example after an invitation). Also for owners: why there is no
// "Edit name" button (office#29): the person uses this operator with a name
// they set themselves (list_staff's can_rename is false, sent to owners only).
import type { StaffMember } from '~/utils/drivers'

const props = defineProps<{ member: Pick<StaffMember, 'email' | 'signed_in' | 'is_me' | 'can_rename'> }>()
const { t } = useI18n()
const ownName = computed(() => props.member.can_rename === false && !props.member.is_me)
</script>

<template>
  <div v-if="(member.email && !member.is_me) || member.signed_in === false" class="d-flex flex-wrap align-center ga-2 mt-1 text-body-2 text-medium-emphasis" data-testid="staff-contact">
    <span v-if="member.email && !member.is_me" class="text-break" data-testid="staff-email">{{ member.email }}</span>
    <StatusChip v-if="member.signed_in === false" tone="delayed" data-testid="staff-not-signed-in">{{ t('staff.notSignedIn') }}</StatusChip>
  </div>
  <div v-if="ownName" class="mt-1 text-caption text-medium-emphasis" data-testid="staff-own-name">{{ t('staffName.ownNameOnly') }}</div>
</template>
