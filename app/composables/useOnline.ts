/** What the browser says: false is no network at all, true may still mean no internet. */
export const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false

/** A new connection needs a moment (address, name lookup) before a request gets through. */
export const BACK_ONLINE_MS = 1_000

/** True while the browser has no connection. */
export function useOffline() {
  const offline = ref(false)
  const update = () => {
    offline.value = !isOnline()
  }
  onMounted(() => {
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('online', update)
    window.removeEventListener('offline', update)
  })
  return offline
}

/**
 * Runs `fn` once the browser is back online after a drop (office#11), while
 * the component is mounted. When `fn` returns a number, it runs again after
 * that many milliseconds, with the next `attempt` (from 1), unless the
 * connection drops again.
 */
export function onBackOnline(fn: (attempt: number) => unknown) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = () => clearTimeout(timer)
  function runIn(ms: number, attempt: number) {
    cancel()
    timer = setTimeout(() => {
      const again = fn(attempt)
      if (typeof again === 'number') runIn(again, attempt + 1)
    }, ms)
  }
  const online = () => runIn(BACK_ONLINE_MS, 1)
  onMounted(() => {
    window.addEventListener('online', online)
    window.addEventListener('offline', cancel)
  })
  onBeforeUnmount(() => {
    cancel()
    window.removeEventListener('online', online)
    window.removeEventListener('offline', cancel)
  })
}
