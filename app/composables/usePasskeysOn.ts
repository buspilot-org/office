import { browserHasPasskeys } from '~/utils/passkey'

let asked: Promise<boolean> | null = null

/** Asks Supabase Auth's public settings once per visit; a failed answer is asked again. */
function serverHasPasskeys(url: string, key: string) {
  asked ??= fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
    .then(async (res) => {
      if (!res.ok) throw new Error(`settings: ${res.status}`)
      return (await res.json() as { passkeys_enabled?: boolean }).passkeys_enabled === true
    })
    .catch(() => {
      asked = null
      return false
    })
  return asked
}

/**
 * True once it is known that both this browser and the Supabase project can
 * use passkeys (office#12). Everything about passkeys stays hidden otherwise.
 */
export function usePasskeysOn() {
  const on = ref(false)
  const { url, key } = useRuntimeConfig().public.supabase
  async function check() {
    if (!on.value && browserHasPasskeys()) on.value = await serverHasPasskeys(url, key)
  }
  onMounted(check)
  return { on: readonly(on), check }
}

/** For tests: ask again. */
export function forgetPasskeysOn() {
  asked = null
}
