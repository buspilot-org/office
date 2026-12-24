// Drivers and their vehicles (driver_vehicle).

/** What to insert and delete to get from the current set of ids to the desired one. */
export function diffIds(current: readonly string[], desired: readonly string[]): { add: string[], remove: string[] } {
  const cur = new Set(current)
  const want = new Set(desired)
  return {
    add: [...want].filter(id => !cur.has(id)),
    remove: [...cur].filter(id => !want.has(id)),
  }
}

/**
 * The short form of a user ID shown in Office (the first 8 characters). The
 * ID never changes, unlike names (server#202).
 */
export function shortId(userId: string): string {
  return userId.slice(0, 8)
}

/**
 * A label for a staff member without a display name: others are told apart
 * by the start of their user id.
 */
export function staffLabel(userId: string, ownUserId: string | null, labels: { you: string, driver: string }): string {
  if (userId === ownUserId) return labels.you
  return `${labels.driver} ${shortId(userId)}`
}

/**
 * A staff member's name where the console knows it (list_staff, or the copy
 * of the name in checklist records for people who have left), else the label
 * above.
 */
export function personLabel(
  userId: string | null,
  names: ReadonlyMap<string, string>,
  ownUserId: string | null,
  labels: { you: string, driver: string, unknown: string },
): string {
  if (!userId) return labels.unknown
  const name = names.get(userId)
  if (name) return userId === ownUserId ? `${name} (${labels.you})` : name
  return staffLabel(userId, ownUserId, labels)
}

// -----------------------------------------------------------------------------
// Staff list, names and invitations (server#32)
// -----------------------------------------------------------------------------

export type StaffRoleKind = 'owner' | 'editor' | 'driver'

/**
 * A row of list_staff(): email only for owners (and one's own row);
 * signed_in (has used this operator: opened it in Office, joined a shift
 * or ran a checklist) only for owners. display_name is the person's own
 * name once they have used this operator, else null (server#202).
 */
export interface StaffMember {
  user_id: string
  role: StaffRoleKind
  display_name: string | null
  email: string | null
  is_me: boolean
  signed_in: boolean | null
  added_at: string
  /**
   * A driver without an email address (server#393): signs in only with a
   * staff card on a shared phone. The name is there from the start.
   */
  card_only: boolean
}

/**
 * Names to show: the current staff names (list_staff) win over the copies in
 * records, which still name people who have left.
 */
export function mergeStaffNames(fromRecords: ReadonlyMap<string, string>, staff: readonly Pick<StaffMember, 'user_id' | 'display_name'>[]): Map<string, string> {
  const names = new Map(fromRecords)
  for (const s of staff) {
    const name = s.display_name?.trim()
    if (name) names.set(s.user_id, name)
  }
  return names
}

/** Same rules as the server: white space collapsed, at most 60 characters, no control characters. */
export const DISPLAY_NAME_MAX = 60
export function cleanDisplayName(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}
export function displayNameProblem(value: string): 'tooLong' | 'invalid' | null {
  const name = cleanDisplayName(value)
  if ([...name].length > DISPLAY_NAME_MAX) return 'tooLong'
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F-\u009F]/.test(name)) return 'invalid'
  return null
}

/** A plausible email address (the server checks again). */
export function isEmail(value: string): boolean {
  const v = value.trim()
  return v.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)
}

/** What the add-driver Edge Function answered, as an i18n key under staff.addDriver. */
export type AddDriverProblem = 'notAllowed' | 'notSignedIn' | 'invalid' | 'rateLimited' | 'failed' | 'unknown'

/**
 * The new driver's user ID, or why there is none. `unknown`: no clear answer,
 * so they may have been added. [httpStatus]: of an error answer; the gateway
 * refuses an ended session (401) and a missing function (404) in words of its
 * own, before anybody is added.
 */
export function addDriverOutcome(answer: { status?: unknown, user_id?: unknown, error?: unknown } | null | undefined, httpStatus?: number): { userId: string } | { problem: AddDriverProblem } {
  if (answer?.status === 'added' && typeof answer.user_id === 'string') return { userId: answer.user_id }
  switch (answer?.error) {
    case 'not_allowed': return { problem: 'notAllowed' }
    case 'not_signed_in': return { problem: 'notSignedIn' }
    case 'invalid_request': return { problem: 'invalid' }
    case 'rate_limited': return { problem: 'rateLimited' }
    case 'failed': return { problem: 'failed' }
  }
  if (httpStatus === 401) return { problem: 'notSignedIn' }
  if (httpStatus === 404) return { problem: 'failed' }
  return { problem: 'unknown' }
}

/** What the invite-staff Edge Function answered, as an i18n key under staff.invite. */
export type InviteOutcome = 'added' | 'alreadyStaff' | 'notAllowed' | 'notSignedIn' | 'invalidEmail' | 'invalid' | 'rateLimited' | 'failed'

export function inviteOutcome(answer: { status?: unknown, error?: unknown, field?: unknown } | null | undefined): InviteOutcome {
  if (answer?.status === 'added') return 'added'
  if (answer?.status === 'already_staff') return 'alreadyStaff'
  switch (answer?.error) {
    case 'not_allowed': return 'notAllowed'
    case 'not_signed_in': return 'notSignedIn'
    case 'rate_limited': return 'rateLimited'
    case 'invalid_request': return answer.field === 'email' ? 'invalidEmail' : 'invalid'
    default: return 'failed'
  }
}
