// Operator reference data kept between pages (office#117, #143): vehicles,
// routes, the schedule, the stops, the audiences and the staff list change
// rarely, and every page used to read them again when it opened. A read is
// kept for REFERENCE_MAX_AGE_MS; after that the next page that needs it
// reads it again.
//
// Changes made in this tab clear the operator's entries: pages call
// useOperatorLoader's reload() after a save, and reload() forgets the
// operator's reference data before it loads (reloadKinds: only some kinds).
// A save that changes none of it calls refresh() instead. Changes made
// elsewhere (another person, another tab) show after the max age at the
// latest.
//
// The cache lives in this tab's memory only (Office is a single-page app,
// ssr: false). It is cleared when someone signs out here and when another
// person's memberships load (useOperator). Callers must not change what they
// get: the same arrays go to every page that asks.

export const REFERENCE_MAX_AGE_MS = 5 * 60_000

export type ReferenceKind = 'vehicles' | 'routes' | 'schedule' | 'stops' | 'stopsBare' | 'audiences' | 'staff' | 'staffRecords'

interface Entry {
  at: number
  value: Promise<unknown>
}

const entries = new Map<string, Entry>()
const keyOf = (operatorId: string, kind: ReferenceKind) => `${operatorId}/${kind}`

/**
 * The value `read` gives, kept per operator and kind. Pages that ask at the
 * same time share one read. A failed read is not kept: `read` must throw on
 * an error, so the next page reads again.
 */
export function cachedReference<T>(operatorId: string, kind: ReferenceKind, read: () => Promise<T>, now = Date.now()): Promise<T> {
  const key = keyOf(operatorId, kind)
  const hit = entries.get(key)
  if (hit && now - hit.at < REFERENCE_MAX_AGE_MS) return hit.value as Promise<T>
  const value = read()
  entries.set(key, { at: now, value })
  value.catch(() => {
    if (entries.get(key)?.value === value) entries.delete(key)
  })
  return value
}

/**
 * Forgets reference data: of one operator or (without one) of every
 * operator; all kinds, or the ones named.
 */
export function forgetReferences(operatorId?: string | null, kinds?: readonly ReferenceKind[]) {
  if (!operatorId && !kinds) {
    entries.clear()
    return
  }
  for (const key of [...entries.keys()]) {
    const [op, kind] = key.split('/') as [string, ReferenceKind]
    if ((!operatorId || op === operatorId) && (!kinds || kinds.includes(kind))) entries.delete(key)
  }
}
