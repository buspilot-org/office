// Cloudflare Turnstile, the captcha in front of the sign-in code request
// (office#70, server#10). Supabase Auth checks the token when captcha is on
// for the project; while it is off, the token is ignored. The site key is
// public (NUXT_PUBLIC_TURNSTILE_SITE_KEY); without it there is no captcha.

export const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com'
export const TURNSTILE_SCRIPT = `${TURNSTILE_ORIGIN}/turnstile/v0/api.js?render=explicit`

/** The part of the Turnstile API that Office uses. */
export interface TurnstileApi {
  render: (el: HTMLElement, options: {
    'sitekey': string
    'callback': (token: string) => void
    'expired-callback': () => void
    'error-callback': () => void
    'theme': 'light' | 'dark'
    'language': string
    'size': 'flexible'
    'response-field': boolean
    'action'?: string
  }) => string | undefined
  reset: (widgetId: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window { turnstile?: TurnstileApi }
}

let loading: Promise<TurnstileApi> | null = null

/** Loads the Turnstile script once and resolves with its API. */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT
    script.onload = () => {
      if (window.turnstile) resolve(window.turnstile)
      else reject(new Error('Turnstile did not load'))
    }
    script.onerror = () => reject(new Error('Turnstile did not load'))
    document.head.appendChild(script)
  }).catch((e: unknown) => {
    // Let the next sign-in page try again.
    loading = null
    throw e
  })
  return loading
}

/** True when Supabase Auth refused the request because of the captcha. */
export function isCaptchaError(err: { code?: string } | null | undefined) {
  return err?.code === 'captcha_failed'
}
