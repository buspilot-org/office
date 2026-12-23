/** What the browser says: false is reliable (no network at all), true may still mean no internet. */
export const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false

/** A new connection needs a moment (address, name lookup) before a request gets through. */
export const BACK_ONLINE_MS = 1_000

/** Runs `fn` once the browser is back online after a drop (office#11), while the component is mounted. */
export function onBackOnline(fn: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = () => clearTimeout(timer)
  function online() {
    cancel()
    timer = setTimeout(fn, BACK_ONLINE_MS)
  }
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
