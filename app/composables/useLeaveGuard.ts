/**
 * While `holds()` is true, the browser asks before the page is reloaded or
 * closed: for things that are shown once and would be lost.
 */
export function useLeaveGuard(holds: () => boolean) {
  function onLeave(e: BeforeUnloadEvent) {
    if (holds()) e.preventDefault()
  }
  onMounted(() => window.addEventListener('beforeunload', onLeave))
  onBeforeUnmount(() => window.removeEventListener('beforeunload', onLeave))
}
