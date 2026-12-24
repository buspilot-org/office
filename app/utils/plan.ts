// The operator's plan and what it uses (office#90, server#182:
// operator_plan_usage). Limits are null when unlimited; while the server does
// not enforce limits (limited false) everything is available.

import { daysBefore } from './shiftLog'

export interface PlanEntitlements {
  max_vehicles: number | null
  scheduled_routes: boolean
  active_days_per_month: number | null
  /** Days of trip history, today included (server#365). Missing on an older server: no limit. */
  history_days?: number | null
  fleet_features: boolean
  gtfs_publishing: boolean
  compliance: boolean
  public_api: boolean
}

export interface PlanUsage {
  plan: string
  limited: boolean
  entitlements: PlanEntitlements
  /** Today in the operator's time zone (YYYY-MM-DD). */
  today: string
  vehicles_counted_today: number
  days_used_this_month: number
}

/** The feature switches, in the order the plan page lists them. */
export const PLAN_FEATURES = ['scheduled_routes', 'fleet_features', 'gtfs_publishing', 'compliance', 'public_api'] as const
export type PlanFeature = typeof PLAN_FEATURES[number]

/** A plan usage from the RPC, or null when it is not one (unknown operator, old server). */
export function parsePlanUsage(value: unknown): PlanUsage | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  const e = v.entitlements
  if (typeof v.plan !== 'string' || typeof v.limited !== 'boolean' || !e || typeof e !== 'object') return null
  if (typeof v.vehicles_counted_today !== 'number' || typeof v.days_used_this_month !== 'number' || typeof v.today !== 'string') return null
  return value as PlanUsage
}

/** Whether the plan's vehicle limit is reached today (no room for another vehicle that counts). */
export function vehicleLimitReached(u: PlanUsage | null): boolean {
  const max = u?.limited ? u.entitlements.max_vehicles : null
  return max !== null && max !== undefined && u!.vehicles_counted_today >= max
}

/** Days of trip history the plan covers, today included (never less than today); null without a limit. */
export function historyDaysCovered(u: PlanUsage | null): number | null {
  const days = u?.limited ? u.entitlements.history_days : null
  return typeof days === 'number' ? Math.max(days, 1) : null
}

/** The first service date whose trips the plan can look up, as the server counts; null without a limit. */
export function historyFirstDay(u: PlanUsage | null): string | null {
  const days = historyDaysCovered(u)
  return days === null ? null : daysBefore(u!.today, days - 1)
}

/** Whether the plan's days this month are used up. */
export function daysUsedUp(u: PlanUsage | null): boolean {
  const max = u?.limited ? u.entitlements.active_days_per_month : null
  return max !== null && max !== undefined && u!.days_used_this_month >= max
}
