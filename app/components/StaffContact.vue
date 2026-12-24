<script setup lang="ts">
// Under a staff member's name: a short form of their user ID, which never
// changes (server#202: names are the person's own and may change; the ID is
// how an operator tells people apart, also in the shift log export; not when
// the row's label already is that short ID, for people without a name); their
// email (owners only; list_staff sends it to nobody else), or that they have
// none (server#393: they sign in only with a staff card); and, for owners,
// whether they have used this operator yet (for example after an invitation).
import type { StaffMember } from '~/utils/drivers'

defineProps<{ member: Pick<StaffMember, 'user_id' | 'display_name' | 'email' | 'signed_in' | 'is_me' | 'card_only'> }>()
const { t } = useI18n()
</script>

<template>
  <div class="d-flex flex-wrap align-center ga-2 mt-1 text-body-2 text-medium-emphasis" data-testid="staff-contact">
    <span v-if="member.display_name" class="text-caption" :title="member.user_id" data-testid="staff-id">{{ t('staff.id', { id: shortId(member.user_id) }) }}</span>
    <span v-if="member.email && !member.is_me" class="text-break" data-testid="staff-email">{{ member.email }}</span>
    <span v-else-if="member.card_only" data-testid="staff-no-email">{{ t('staff.noEmail') }}</span>
    <StatusChip v-if="member.signed_in === false" tone="delayed" data-testid="staff-not-signed-in">{{ t('staff.notSignedIn') }}</StatusChip>
  </div>
</template>
