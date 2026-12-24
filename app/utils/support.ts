// Managed mode (office#96, server#189): an owner lets Buspilot support edit
// for 7 or 30 days. Grants come from public.support_access, support's
// changes from public.support_change.

/** The periods an owner can choose (the server accepts only these). */
export const SUPPORT_DAYS = [7, 30] as const

export interface SupportGrant {
  id: string
  granted_at: string
  valid_until: string
  ended_at: string | null
}

/** The grant open at `now`, or null. */
export function openGrant(rows: readonly SupportGrant[], now: Date): SupportGrant | null {
  const open = rows.filter(r => r.ended_at === null && new Date(r.valid_until).getTime() > now.getTime())
  return open.sort((a, b) => b.valid_until.localeCompare(a.valid_until))[0] ?? null
}

/** How a past grant ended: ended early by an owner, or ran out. */
export function grantState(g: SupportGrant, now: Date): 'open' | 'ended' | 'expired' {
  if (g.ended_at !== null) return 'ended'
  return new Date(g.valid_until).getTime() > now.getTime() ? 'open' : 'expired'
}

/** Tables with a plain-words name (support.tables.<table>); others are "other data". */
export const SUPPORT_TABLES = [
  'operator', 'route', 'stop', 'trip_pattern', 'pattern_stop', 'shape', 'trip', 'service_calendar', 'calendar_exception',
  'trip_instance', 'trip_instance_stop', 'vehicle', 'vehicle_booking', 'driver_vehicle', 'audience', 'membership', 'post',
  'checklist', 'checklist_item', 'planned_shift', 'planned_shift_trip', 'weekly_shift', 'weekly_shift_trip', 'public_code', 'invite_code', 'tag',
  'tracking_device', 'vehicle_credential', 'checklist_record', 'checklist_vehicle', 'audience_route', 'trip_instance_audience',
  'route_recording', 'print_sheet', 'operator_link', 'public_route_member',
  'shared_phone', 'shift_overlap', 'readable_link', 'readable_link_name',
] as const

export function supportTableKey(table: string): string {
  return (SUPPORT_TABLES as readonly string[]).includes(table) ? table : 'other'
}

/** "12月12日 18:30" / "December 12, 18:30" in the operator's time zone. */
export function formatSupportTime(iso: string, locale: string, timeZone: string, withYear = false): string {
  return new Intl.DateTimeFormat(locale, {
    ...(withYear ? { year: 'numeric' } : {}), month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone,
  }).format(new Date(iso))
}
