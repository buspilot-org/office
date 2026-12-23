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
 * Back online after a drop, the page loads again (office#11), a few times
 * while that fails. `backOnline: 'ifEmpty'` is for pages whose load fills
 * form fields: only while nothing was loaded yet, so typed text stays.
 * `backOnline: 'own'`: the page reads by itself then.
 */
export function useOperatorLoader(load: (operatorId: string, isStale: () => boolean) => Promise<void>, options: { backOnline?: 'reload' | 'ifEmpty' | 'own' } = {}) {
  const op = useOperator()
  const loading = ref(false)
  const error = ref<string | null>(null)
  let run = 0
  // The operator whose data the page shows.
  let loadedFor: string | null = null

  async function runLoad() {
    const id = op.currentId.value
    if (!id) return
    const mine = ++run
    const isStale = () => mine !== run || op.currentId.value !== id
    loading.value = true
    error.value = null
    try {
      await load(id, isStale)
      if (!isStale()) loadedFor = id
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

  if (options.backOnline !== 'own') {
    onBackOnline((attempt) => {
      if (options.backOnline === 'ifEmpty' && loadedFor === op.currentId.value) return
      if (attempt > 1 && !loading.value && !error.value) return
      // A load from before the drop may hang, also in the reference cache.
      if (attempt === 1) void (loading.value ? reload() : runLoad())
      else if (!loading.value) void runLoad()
      return attempt < 4 ? 5_000 : undefined
    })
  }

  watch(op.currentId, runLoad, { immediate: true })
  return { loading, error, reload, reloadKinds, refresh: runLoad }
}
