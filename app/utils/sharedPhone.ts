// Shared phones (server#390, office#186): phones an operator keeps for
// several drivers. Each is registered with a one-time code of its own
// (public.issue_shared_phone_code: 12 letters and digits, 30 minutes, one
// phone), which goes into the setup QR code as `phoneCode`
// (utils/phoneSetup.ts). The phone then appears in public.shared_phone under
// the ID the code was issued with: that is how Office sees that it is
// registered. Staff cards (vehicle-app#24) will work only on these phones.

/** The columns of public.shared_phone that Office reads. */
export const SHARED_PHONE_COLUMNS = 'id, name, created_by, created_at, last_used_at'

export interface SharedPhone {
  id: string
  name: string
  /** Who made its code; null once that account is gone. */
  created_by: string | null
  created_at: string
  /** The last sign-in with a staff card on it. */
  last_used_at: string | null
}

/**
 * What Office knows about the operator's shared phones. `missing`: the
 * server does not have them yet, so shared phones are set up as before.
 */
export type SharedPhonesState = 'loading' | 'ready' | 'missing' | 'failed'

/** The answer of public.issue_shared_phone_code. */
export interface SharedPhoneCode {
  /** The ID the phone will have in public.shared_phone. */
  id: string
  code: string
  expiresAt: string
}

/** Reads issue_shared_phone_code's answer; null when it is not the expected shape. */
export function parseSharedPhoneCode(data: unknown): SharedPhoneCode | null {
  if (!data || typeof data !== 'object') return null
  const { id, code, expires_at: expiresAt } = data as Record<string, unknown>
  if (typeof id !== 'string' || !id) return null
  if (typeof code !== 'string' || !/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) return null
  if (typeof expiresAt !== 'string' || Number.isNaN(Date.parse(expiresAt))) return null
  return { id, code, expiresAt }
}

// PostgREST: no such table or function in its schema; Postgres: no such table or function.
const NOT_ON_SERVER = new Set(['PGRST205', 'PGRST202', '42P01', '42883'])

/** True when an error says that the server does not have shared phones (or staff cards) yet. */
export function sharedPhonesMissing(error: unknown): boolean {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : null
  return typeof code === 'string' && NOT_ON_SERVER.has(code)
}

/** By name ("Phone 2" before "Phone 10"), then the older one first. */
export function sortSharedPhones(phones: readonly SharedPhone[], locale: string): SharedPhone[] {
  const byName = new Intl.Collator(locale, { numeric: true })
  return [...phones].sort((a, b) => byName.compare(a.name, b.name) || Date.parse(a.created_at) - Date.parse(b.created_at))
}

/** How often the open dialog asks whether the phone is registered. */
export const REGISTERED_CHECK_MS = 4_000
/** Asked a little longer than the code works: the phone may use it in the last second. */
export const REGISTERED_GRACE_MS = 15_000
