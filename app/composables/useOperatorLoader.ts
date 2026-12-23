/**
 * Runs `load` for the current operator now and whenever the operator switcher
 * changes it. Pages keep their data in refs that `load` fills.
 *
 * A newer run makes older ones stale: `load` must check `isStale()` after
 * each await and return without touching its refs, so a slow response for
 * the previous operator never overwrites the current one.
 *
 * Reference data read through utils/referenceCache (office#117) is kept
 * between pages. `reload()` is for after a change: it forgets the
 * operator's reference data first (`reloadKinds(kinds)`: only those kinds), so
 * the page and the next ones read it again. `refresh()` is for timers and
 * for saves that change no reference data (office#143): it keeps what is
 * cached.
 *
 * A load that failed runs again once the browser is back online (office#11).
 * Pages that read by themselves then turn that off (`retryOnline: false`).
 */
export function useOperatorLoader(load: (operatorId: string, isStale: () => boolean) => Promise<void>, options: { retryOnline?: boolean } = {}) {
  const op = useOperator()
  const loading = ref(false)
  const error = ref<string | null>(null)
  let run = 0

  async function runLoad() {
    const id = op.currentId.value
    if (!id) return
    const mine = ++run
    const isStale = () => mine !== run || op.currentId.value !== id
    loading.value = true
    error.value = null
    try {
      await load(id, isStale)
    }
    catch (err) {
      if (!isStale()) {
        error.value = err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : String(err)
      }
    }
    finally {
      if (mine === run) loading.value = false
    }
  }

  function reload() {
    forgetReferences(op.currentId.value)
    return runLoad()
  }

  /** reload() that forgets only these kinds (office#143). */
  function reloadKinds(kinds: readonly ReferenceKind[]) {
    forgetReferences(op.currentId.value, kinds)
    return runLoad()
  }

  if (options.retryOnline !== false) {
    onBackOnline(() => {
      if (error.value && !loading.value) void runLoad()
    })
  }

  watch(op.currentId, runLoad, { immediate: true })
  return { loading, error, reload, reloadKinds, refresh: runLoad }
}
