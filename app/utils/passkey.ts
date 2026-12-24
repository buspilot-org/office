// Passkeys for staff sign-in (office#12), next to the email code. Supabase
// Auth keeps them; this maps its and the browser's errors to plain messages.
import { isCaptchaError } from './turnstile'

/** True when this browser can use passkeys (only on https or localhost). */
export function browserHasPasskeys() {
  return typeof window !== 'undefined' && window.isSecureContext && typeof window.PublicKeyCredential === 'function'
    && typeof navigator.credentials?.create === 'function'
}

export type PasskeyProblem = 'cancelled' | 'already' | 'tooMany' | 'unknown' | 'wrongAddress' | 'rateLimited' | 'captcha' | 'failed'

interface PasskeyError { code?: string, status?: number, name?: string, cause?: unknown }

/** Which message to show for a failed passkey request. */
export function passkeyProblem(err: unknown): PasskeyProblem {
  const e = (err ?? {}) as PasskeyError
  const cause = (e.cause ?? {}) as PasskeyError
  if (isCaptchaError(e)) return 'captcha'
  // The browser gives one answer for "closed the window", "took too long" and
  // "no passkey here", on purpose.
  if ([e.name, cause.name].some(n => n === 'NotAllowedError' || n === 'AbortError') || e.code === 'ERROR_CEREMONY_ABORTED') return 'cancelled'
  if (e.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || e.code === 'webauthn_credential_exists') return 'already'
  if (e.code === 'too_many_passkeys') return 'tooMany'
  // Removed in Office, but still saved on the device.
  if (e.code === 'webauthn_verification_failed' || e.code === 'webauthn_credential_not_found') return 'unknown'
  // Opened at another address than the passkeys belong to (a preview).
  if (e.code === 'ERROR_INVALID_DOMAIN' || e.code === 'ERROR_INVALID_RP_ID' || cause.name === 'SecurityError') return 'wrongAddress'
  if (e.status === 429) return 'rateLimited'
  return 'failed'
}

/**
 * True when the database would not store or remove a passkey. That happens
 * while the person is signed in on a shared phone with their staff card, and
 * for 10 minutes after (server#391), so that a borrowed card and PIN cannot
 * add a passkey. Auth answers with a 500 that does not say why, and its
 * client passes on only the status and "Database error …", so the message
 * names the staff card as the likely reason.
 */
export function passkeyChangeRefused(err: unknown): boolean {
  const e = (err ?? {}) as { status?: number, message?: unknown }
  return e.status === 500 && typeof e.message === 'string' && e.message.startsWith('Database error')
}
