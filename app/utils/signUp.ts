// Self-service sign-up (office#126, server#259, server#307): the answers of
// the two Edge Functions, turned into what the pages show, and the checks of
// the operator form. The server checks everything again.

/** Turnstile actions: each function accepts only its own widget's tokens. */
export const SIGN_UP_ACTION = 'sign-up'
export const CREATE_OPERATOR_ACTION = 'create-operator'

export const OPERATOR_NAME_MAX = 100
export const SIGN_UP_LANGUAGES = ['ja', 'en'] as const
export type SignUpLanguage = typeof SIGN_UP_LANGUAGES[number]
export const DEFAULT_TIME_ZONE = 'Asia/Tokyo'

type Answer = Record<string, unknown> | null | undefined

export type AccountOutcome =
  | 'ok' | 'invalidEmail' | 'captchaFailed' | 'closed' | 'rateLimited' | 'notSetUp' | 'failed'

/** sign-up-account's answer (the same for new and existing addresses). */
export function accountOutcome(answer: Answer): AccountOutcome {
  if (answer?.status === 'ok') return 'ok'
  switch (answer?.error) {
    case 'invalid_request': return 'invalidEmail'
    case 'captcha_failed': return 'captchaFailed'
    case 'sign_up_closed': return 'closed'
    case 'rate_limited': return 'rateLimited'
    case 'captcha_not_configured': return 'notSetUp'
    default: return 'failed'
  }
}

export type OperatorOutcome =
  | { kind: 'created', operatorId: string }
  | { kind: 'invalid', field: OperatorField }
  | { kind: 'alreadyHasOperator' | 'notAllowed' | 'captchaFailed' | 'closed' | 'rateLimited' | 'notSetUp' | 'signedOut' | 'failed' }

export type OperatorField = 'name' | 'languages' | 'timezone' | 'referral_code'
const FIELDS: readonly string[] = ['name', 'languages', 'timezone', 'referral_code']

/** create-operator's answer. */
export function operatorOutcome(answer: Answer): OperatorOutcome {
  if (typeof answer?.operator_id === 'string') return { kind: 'created', operatorId: answer.operator_id }
  switch (answer?.error) {
    case 'invalid_request': {
      const field = String(answer.field ?? '')
      return FIELDS.includes(field) ? { kind: 'invalid', field: field as OperatorField } : { kind: 'failed' }
    }
    case 'already_has_operator': return { kind: 'alreadyHasOperator' }
    case 'not_allowed': return { kind: 'notAllowed' }
    case 'captcha_failed': return { kind: 'captchaFailed' }
    case 'sign_up_closed': return { kind: 'closed' }
    case 'rate_limited': return { kind: 'rateLimited' }
    case 'captcha_not_configured': return { kind: 'notSetUp' }
    case 'not_signed_in': return { kind: 'signedOut' }
    default: return { kind: 'failed' }
  }
}

/**
 * The name for the checks: ASCII whitespace collapsed, trimmed. The form
 * sends it only trimmed and the server collapses spaces itself, so a
 * full-width space (U+3000) stays as typed.
 */
export function cleanOperatorName(name: string): string {
  return name.replace(/[ \t\n\r\f\v]+/g, ' ').trim()
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001F\u007F-\u009F]/

export function operatorNameProblem(name: string): 'required' | 'tooLong' | null {
  const clean = cleanOperatorName(name)
  if (!clean || CONTROL.test(clean)) return 'required'
  if ([...clean].length > OPERATOR_NAME_MAX) return 'tooLong'
  return null
}

/** An optional referral code: 1–32 letters, digits or hyphens. */
export function referralCodeValid(code: string): boolean {
  const c = code.trim()
  return c === '' || /^[A-Za-z0-9-]{1,32}$/.test(c)
}

const REFERRAL_KEY = 'buspilot-referral-code'

/**
 * Keeps the code of a link /login?ref=CODE for this browser tab until the
 * operator form asks for it (office#166): sign-in comes in between. Anything
 * that is not a code is ignored. Returns whether the link had one.
 */
export function rememberReferralCode(ref: unknown): boolean {
  if (typeof ref !== 'string' || !ref.trim() || !referralCodeValid(ref)) return false
  try {
    sessionStorage.setItem(REFERRAL_KEY, ref.trim())
  }
  catch { /* no storage: the person can type the code */ }
  return true
}

/** The code of the link this tab was opened with, or ''. */
export function rememberedReferralCode(): string {
  try {
    const code = sessionStorage.getItem(REFERRAL_KEY) ?? ''
    return referralCodeValid(code) ? code : ''
  }
  catch {
    return ''
  }
}

export function forgetReferralCode(): void {
  try {
    sessionStorage.removeItem(REFERRAL_KEY)
  }
  catch { /* nothing kept */ }
}

/** Time zones for the form, the default first; the browser's list when it has one. */
export function timeZones(): string[] {
  let all: string[]
  try {
    all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? []
  }
  catch {
    all = []
  }
  return [DEFAULT_TIME_ZONE, ...all.filter(z => z !== DEFAULT_TIME_ZONE)]
}
