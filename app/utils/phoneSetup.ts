// "Connect a phone": the setup QR code Buspilot Crew scans (payload v1,
// defined by vehicle-app#15 on office#19). For a person's own phone it is per
// operator, holds no secrets (publishable key only) and can be printed and
// pinned in the depot. For a shared phone it also holds a one-time code
// (`phoneCode`, utils/sharedPhone.ts): it is for that one phone, works once
// within 30 minutes and must not be printed or shared. Older versions of the
// app ignore `phoneCode`. Staff sign in on the phone afterwards; the app makes
// the phone's own tracking ID.
//
// Phones send positions straight to the engine (server#41). The payload key
// stays `traccarUrl` (payload v1, agreed with vehicle-app#29); its value is
// the engine's position URL.

export type PhoneKind = 'personal' | 'shelf'

export interface PhoneSetupInput {
  supabaseUrl: string
  supabaseKey: string
  positionsUrl: string
  operatorId: string
  operatorName: string
  phone: PhoneKind
  /** The one-time code that registers a shared phone (server#390). */
  phoneCode?: string
}

export type PhoneSetupProblem = 'positionsMissing' | 'badUrl' | 'secretKey'

/**
 * The position URL from the runtime config: `positionsUrl`
 * (NUXT_PUBLIC_POSITIONS_URL), else the deprecated `traccarUrl`
 * (NUXT_PUBLIC_TRACCAR_URL).
 */
export function positionsUrlFrom(config: { positionsUrl?: unknown, traccarUrl?: unknown }): string {
  const value = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  return value(config.positionsUrl) || value(config.traccarUrl)
}

const isLocal = (url: URL) => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)

/** 'ok' for https, 'http' for http on this computer (debug builds of the app only), else 'bad'. */
export function checkUrl(value: string): 'ok' | 'http' | 'bad' {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:') return 'ok'
    // The app accepts http only in debug builds, for a local stack.
    if (url.protocol === 'http:' && isLocal(url)) return 'http'
    return 'bad'
  }
  catch {
    return 'bad'
  }
}

/** True for keys the app refuses: secret keys and service-role JWTs. */
export function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true
  const parts = key.split('.')
  if (parts.length !== 3) return false
  try {
    const json = atob(parts[1]!.replace(/-/g, '+').replace(/_/g, '/'))
    return (JSON.parse(json) as { role?: unknown }).role === 'service_role'
  }
  catch {
    return false
  }
}

/**
 * The QR payload, or what stops it. `localOnly` means the URLs are http on
 * this computer: only a debug build of the app accepts the code.
 */
export function phoneSetupPayload(input: PhoneSetupInput): { payload: string, localOnly: boolean } | { problem: PhoneSetupProblem } {
  const positionsUrl = input.positionsUrl.trim()
  if (!positionsUrl) return { problem: 'positionsMissing' }
  if (isSecretKey(input.supabaseKey)) return { problem: 'secretKey' }
  const checks = [checkUrl(input.supabaseUrl), checkUrl(positionsUrl)]
  if (checks.includes('bad') || !input.supabaseKey) return { problem: 'badUrl' }
  const payload = {
    t: 'buspilot-setup',
    v: 1,
    supabaseUrl: input.supabaseUrl,
    supabaseKey: input.supabaseKey,
    traccarUrl: positionsUrl,
    operatorId: input.operatorId,
    operatorName: [...input.operatorName.trim()].slice(0, 100).join(''),
    phone: input.phone,
    ...(input.phoneCode ? { phoneCode: input.phoneCode } : {}),
  }
  return { payload: JSON.stringify(payload), localOnly: checks.includes('http') }
}
