// Operator reference data kept between pages (office#117): vehicles, routes,
// the schedule and the staff list change rarely, and every page used to read
// them again when it opened. A read is kept for REFERENCE_MAX_AGE_MS; after
// that the next page that needs it reads it again.
//
// Changes made in this tab clear the operator's entries: pages call
// useOperatorLoader's reload() after a save, and reload() forgets the
// operator's reference data before it loads. Changes made elsewhere (another
// person, another tab) show after the max age at the latest.
//
// The cache lives in this tab's memory only (Office is a single-page app,
// ssr: false). Signing out clears it. Callers must not change what they get:
// the same arrays go to every page that asks.

export const REFERENCE_MAX_AGE_MS = 5 * 60_000

export type ReferenceKind = 'vehicles' | 'routes' | 'schedule' | 'staff' | 'staffRecords'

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

/** Forgets the operator's reference data (all kinds, or the ones named); without an operator, everything. */
export function forgetReferences(operatorId?: string | null, kinds?: readonly ReferenceKind[]) {
  if (!operatorId) {
    entries.clear()
    return
  }
  for (const kind of kinds ?? (['vehicles', 'routes', 'schedule', 'staff', 'staffRecords'] as const)) entries.delete(keyOf(operatorId, kind))
}
