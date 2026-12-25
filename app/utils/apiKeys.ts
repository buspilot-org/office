// Keys of the public API (office#208, server#451): an operator's own systems
// read trips and send notices with one. Everything here is pure. The secret
// itself never passes through here except in newApiKey(), which only checks
// the shape of the server's answer.
import type { Database } from '~/types/database.types'
import { addDays } from './calendar'
import { dateInTimeZone, zonedInstant } from './time'

type Functions = Database['public']['Functions']
export type ApiKey = Functions['list_api_keys']['Returns'][number]
export type ApiKeyEvent = Functions['api_key_log']['Returns'][number]
export type ApiKeyUsage = Functions['api_key_usage']['Returns'][number]

/** What a key can do, in the server's order (private.api_permissions). */
export const API_PERMISSIONS = ['trips:read', 'positions:read', 'vehicles:read', 'notices:read', 'notices:draft', 'notices:publish'] as const
export type ApiPermission = typeof API_PERMISSIONS[number]
/** Parts of a trip: the server refuses them without trips:read. */
const NEEDS_TRIPS: readonly string[] = ['positions:read', 'vehicles:read']
export const needsTrips = (p: string): boolean => NEEDS_TRIPS.includes(p)

/** Translation keys may not hold a colon. */
export const permissionKey = (p: string): string => p.replace(':', '_')

/** The permissions after one was ticked or unticked, in the server's order. */
export function withPermission(current: readonly string[], permission: ApiPermission, on: boolean): ApiPermission[] {
  const next = new Set<string>(current)
  if (on) next.add(permission)
  else next.delete(permission)
  if (!next.has('trips:read')) for (const p of NEEDS_TRIPS) next.delete(p)
  return API_PERMISSIONS.filter(p => next.has(p))
}

/** A key name as the server cleans and checks it: 1-60 characters. */
export const KEY_NAME_MAX = 60
export const cleanKeyName = (s: string): string => s.replace(/\s+/g, ' ').trim()

export interface KeyScope { permissions: readonly string[], allRoutes: boolean, routeIds: readonly string[] }

/**
 * Whether a change lets the key do more: a further permission, or more
 * routes. The server then sends every owner an email (update_api_key).
 */
export function givesMore(before: KeyScope, after: KeyScope): boolean {
  if (after.permissions.some(p => !before.permissions.includes(p))) return true
  if (before.allRoutes) return false
  return after.allRoutes || after.routeIds.some(id => !before.routeIds.includes(id))
}

/** YYYY-MM-DD some years later; 29 February becomes the 28th. */
export function yearsLater(date: string, years: number): string {
  const [y, m, d] = date.split('-') as [string, string, string]
  const year = Number(y) + years
  const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1
  return `${year}-${m}-${m === '02' && d === '29' && !leap ? '28' : d}`
}
/** The end that is suggested. */
export const suggestedEnd = (today: string): string => yearsLater(today, 1)
/** The last day the server takes: the end of that day is within 10 years. */
export const latestEnd = (today: string): string => addDays(yearsLater(today, 10), -1)

/**
 * The end to save, null for none: the end of the chosen day where the
 * operator is. An unchanged day keeps the stored moment, so saving a name
 * does not also change the end.
 */
export function endToSave(date: string | null, stored: string | null, timeZone: string): string | null {
  if (!date) return null
  if (stored && dateInTimeZone(new Date(stored), timeZone) === date) return stored
  return zonedInstant(date, 24 * 3600 - 1, timeZone).toISOString()
}

export type EndProblem = 'missing' | 'past' | 'tooFar'
export function endProblem(date: string, today: string): EndProblem | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'missing'
  if (date < today) return 'past'
  return date > latestEnd(today) ? 'tooFar' : null
}

const DAY_MS = 24 * 3600_000
/** After "Replace" the old key works 7 more days, never past its own end. */
export function oldKeyUntil(expiresAt: string | null, now: Date): Date {
  const week = now.getTime() + 7 * DAY_MS
  return new Date(expiresAt ? Math.min(week, new Date(expiresAt).getTime()) : week)
}

/** The server reminds the owners 14 days before the end. */
export function endsSoon(key: Pick<ApiKey, 'state' | 'expires_at'>, now: Date): boolean {
  return key.state === 'active' && !!key.expires_at && new Date(key.expires_at).getTime() - now.getTime() <= 14 * DAY_MS
}

/** Works now, apart from the plan: also a replaced key in its last days. */
export const keyWorks = (key: Pick<ApiKey, 'state'>): boolean => key.state === 'active' || key.state === 'replaced'

/** The answer of create_api_key and replace_api_key, or null when it is not one. */
export function newApiKey(value: unknown): { id: string, key: string } | null {
  if (!value || typeof value !== 'object') return null
  const { id, key } = value as Record<string, unknown>
  return typeof id === 'string' && typeof key === 'string' && key.startsWith('bpk_') ? { id, key } : null
}

export type ApiKeyAction = 'make' | 'change' | 'replace' | 'end'
export type ApiKeyProblem = 'changedMeanwhile' | 'notAllowed' | 'over' | 'tooManyToday' | 'moreTooOften' | 'tooManyKeys' | 'badName' | 'badRoutes' | 'badPermissions' | 'badEnd' | 'unknown'
const FIELD: Record<string, ApiKeyProblem> = { name: 'badName', routes: 'badRoutes', permissions: 'badPermissions', expires_at: 'badEnd' }

/** Why the server refused, for a sentence under apiKeys.problems; null: another error. */
export function apiKeyProblem(error: { code?: string, hint?: string | null }, action: ApiKeyAction): ApiKeyProblem | null {
  const hint = error.hint ?? ''
  switch (error.code) {
    case 'BP409': return 'changedMeanwhile'
    case '42501': return 'notAllowed'
    case '55000': return 'over'
    case 'BP429': return action === 'change' ? 'moreTooOften' : 'tooManyToday'
    case '22023': return FIELD[hint] ?? null
    case '54000': return hint.startsWith('limit:api_keys_per_operator:') ? 'tooManyKeys' : null
    // No answer from the server (lost connection): it may have done it.
    case undefined:
    case '': return 'unknown'
    default: return null
  }
}

/** Kinds of log entries with a sentence of their own; others are "something else". */
const EVENTS: readonly string[] = ['made', 'changed', 'replaced', 'ended', 'notice_created', 'notice_changed', 'notice_withdrawn']
export const apiEventKey = (kind: string): string => (EVENTS.includes(kind) ? kind : 'other')
/** What an owner changed (api_key_event.changes). */
export const API_CHANGES = ['name', 'permissions', 'routes', 'expires_at'] as const
export const API_LOG_PAGE = 50
export const API_USAGE_DAYS = 30

/** One key's days with requests, newest first, with each day's share of the busiest. */
export function usageDays(usage: readonly ApiKeyUsage[], keyId: string): { day: string, requests: number, share: number }[] {
  const mine = usage.filter(u => u.key_id === keyId).sort((a, b) => b.day.localeCompare(a.day))
  const max = Math.max(1, ...mine.map(u => u.requests))
  return mine.map(u => ({ day: u.day, requests: u.requests, share: u.requests / max }))
}

/** Whether the plan has the public API. Unknown (not read): yes, the server decides. */
export function planHasApi(usage: { limited: boolean, entitlements: { public_api?: boolean } } | null): boolean {
  return !usage?.limited || usage.entitlements.public_api !== false
}
