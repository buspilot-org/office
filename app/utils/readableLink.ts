// Readable links (office#212, server#71): addresses with a name the operator
// chose, buspilot.org/s/hotel-sakura/lobby for a stop and
// /r/hotel-sakura/airport for a route. They forward to the short address,
// which stays the one on printed sheets. Everything here is pure.
import type { SheetKind } from './printSheet'
import { siteOrigin } from './printSheet'

/** The answers of set_readable_links(). The last four change nothing. */
export const LINK_ANSWERS = ['off', 'on', 'waiting', 'invalid', 'no_public_route', 'unavailable', 'too_many'] as const
export type LinkAnswer = typeof LINK_ANSWERS[number]

export interface LinkNameRow { name: string, state: string, created_at: string }

const WORD = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** As typed, the way the server reads it: full-width letters, capitals and spaces around it do not matter. */
export const cleanLinkWord = (s: string): string => s.normalize('NFKC').trim().toLowerCase()

/** The operator's name in the address, as the server checks it. */
export const isLinkName = (s: string): boolean => WORD.test(s) && /[a-z]/.test(s) && s.length >= 3 && s.length <= 40

/** The last part of the address: a route's or stop's slug. */
export const isLinkSlug = (s: string): boolean => WORD.test(s) && s.length <= 63

/** The name to show in addresses: the current one if it works, else the newest that does. */
export function workingName(current: string | null, names: readonly LinkNameRow[]): string | null {
  const ok = names.filter(n => n.state === 'approved')
  if (ok.some(n => n.name === current)) return current
  return [...ok].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.name ?? null
}

/** "buspilot.org/s/hotel-sakura/lobby", as people write it. */
export function readableAddress(base: string, kind: SheetKind, name: string, slug: string): string {
  return `${siteOrigin(base).replace(/^https?:\/\//, '')}/${kind === 'route' ? 'r' : 's'}/${name}/${slug}`
}

/** The same with https://, to copy. */
export function readableUrl(base: string, kind: SheetKind, name: string, slug: string): string {
  return `${siteOrigin(base)}/${kind === 'route' ? 'r' : 's'}/${name}/${slug}`
}
