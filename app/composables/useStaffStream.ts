import { backoff, changedParts, IDLE_MS, LASTED_MS, MIN_BACKOFF_MS, parseSse, staffCounters, type StaffCounters, type StaffPart } from '~/utils/staffStream'
import { engineBaseUrl } from '~/utils/systemStatus'

/**
 * The engine's staff topic for the current operator (utils/staffStream.ts,
 * buspilot-org/server#286): open while the tab is visible, the engine is
 * configured and the person is an owner or editor. `onChange` gets the parts
 * whose counters moved; `fresh` is true for the first event of a connection
 * (read everything: changes may have been missed). `live` is true while the
 * stream is connected and has sent its first event; pages poll slowly then,
 * and as before otherwise.
 */
export function useStaffStream(onChange: (parts: StaffPart[], fresh: boolean) => void) {
  const supabase = useSupabaseClient()
  const config = useRuntimeConfig()
  const op = useOperator()
  const live = ref(false)
  const engineUrl = computed(() => engineBaseUrl(String(config.public.engineUrl ?? ''), String(config.public.positionsUrl ?? '')))
  const visible = ref(typeof document === 'undefined' || document.visibilityState === 'visible')

  let run = 0
  let abort: AbortController | null = null
  // An operator the engine said is not ours to follow (404 or gone): no new tries until it changes.
  let refusedFor: string | null = null

  const wanted = () => visible.value && !!engineUrl.value && op.canEdit.value && !!op.currentId.value && op.currentId.value !== refusedFor

  function stop() {
    run++
    cancelWait?.()
    abort?.abort()
    abort = null
    live.value = false
  }

  function start() {
    stop()
    if (!wanted()) return
    void connect(++run, op.currentId.value as string)
  }

  // The running wait, ended at once by stop().
  let cancelWait: (() => void) | null = null
  const sleep = (ms: number) => new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(t)
      if (cancelWait === done) cancelWait = null
      resolve()
    }
    const t = setTimeout(done, ms)
    cancelWait = done
  })

  async function connect(mine: number, operatorId: string) {
    let delay = MIN_BACKOFF_MS
    let freshToken = false
    const current = () => mine === run
    const retry = async (ms?: number) => {
      const b = backoff(delay)
      delay = b.next
      await sleep(ms ?? b.wait)
    }
    while (current()) {
      if (freshToken) {
        await supabase.auth.refreshSession().catch(() => undefined)
        freshToken = false
        if (!current()) return
      }
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token
      if (!current()) return
      if (!token) {
        await retry()
        continue
      }
      const ctrl = new AbortController()
      abort = ctrl
      let idle = setTimeout(() => ctrl.abort(), IDLE_MS)
      const arm = () => {
        clearTimeout(idle)
        idle = setTimeout(() => ctrl.abort(), IDLE_MS)
      }
      let res: Response
      try {
        res = await fetch(`${engineUrl.value}/v1/live/stream?topics=${encodeURIComponent(`staff:${operatorId}`)}`, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
          signal: ctrl.signal,
        })
      }
      catch {
        clearTimeout(idle)
        if (!current()) return
        await retry()
        continue
      }
      if (!res.ok || !res.body) {
        clearTimeout(idle)
        ctrl.abort()
        if (!current()) return
      }
      if (res.status === 404 || res.status === 400) {
        // 404: not an owner or editor here as the engine sees it (support
        // access, or a role granted seconds ago: the next page or operator
        // switch tries again); 400: an engine without the topic. Poll as before.
        refusedFor = operatorId
        return
      }
      if (res.status === 401) {
        freshToken = true
        await retry()
        continue
      }
      if (!res.ok || !res.body) {
        const after = Number(res.headers.get('retry-after'))
        await retry(Number.isFinite(after) && after > 0 ? Math.max(after * 1000, backoff(delay).wait) : undefined)
        continue
      }
      let before: StaffCounters | null = null
      let end: string | null = null
      const openedAt = Date.now()
      try {
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
        let pending = ''
        for (;;) {
          const { value, done } = await reader.read()
          if (done || !current()) break
          arm()
          const parsed = parseSse(pending + value)
          pending = parsed.rest
          for (const e of parsed.events) {
            if (e.name === 'end') end = typeof e.data?.reason === 'string' ? e.data.reason : 'unknown'
            else if (e.name === 'gone') end = 'gone'
            const counters = staffCounters(e)
            if (!counters) continue
            const parts = changedParts(before, counters)
            const fresh = before === null
            before = counters
            live.value = true
            if (parts.length > 0) onChange(parts, fresh)
          }
          if (end !== null) break
        }
      }
      catch {
        // Dropped, or the idle timer ran out.
      }
      finally {
        clearTimeout(idle)
        ctrl.abort()
        if (current()) live.value = false
      }
      if (!current()) return
      if (end === 'gone' || end === 'not_found') {
        refusedFor = operatorId
        return
      }
      if (end === 'token_expired') {
        freshToken = true
        await sleep(1000)
        continue
      }
      // A stream that delivered: back after the engine's retry time; otherwise back off.
      // A connection that lasted: back after the engine's retry time. One
      // that dropped soon after it opened (a proxy cutting it) backs off, so
      // that each reconnect's full read does not come every few seconds.
      if (before !== null && end === null && Date.now() - openedAt >= LASTED_MS) {
        delay = MIN_BACKOFF_MS
        await sleep(MIN_BACKOFF_MS)
      }
      else await retry(end === null ? undefined : Math.max(15_000, backoff(delay).wait))
    }
  }

  function onVisibility() {
    visible.value = document.visibilityState === 'visible'
  }
  watch([visible, engineUrl, () => op.canEdit.value, () => op.currentId.value], () => {
    if (op.currentId.value !== refusedFor) refusedFor = null
    start()
  })
  // Back online: connect now, not after the back-off (or on a connection
  // that died with the network and still looks open).
  onBackOnline(start)
  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibility)
    start()
  })
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibility)
    stop()
  })

  return { live }
}
