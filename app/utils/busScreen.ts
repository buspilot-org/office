// Bus screens (server#269, office#131): a tablet or a car's centre screen that
// stays in one bus, signed in as that bus and not as a person. Staff start
// their shift on it by tapping their name in Crew. Office connects a screen
// with a one-time code (public.issue_bus_screen_code: 12 letters and digits,
// 30 minutes) and disconnects it (public.revoke_bus_screen). The screen's
// sign-in is a driver row of its own, so pages that read staff_role or
// driver_vehicle directly leave those users out (list_staff already does).

/** A row of public.bus_screen as the Vehicles page reads it. */
export interface BusScreen {
  user_id: string
  vehicle_id: string
  created_at: string
}

/** The answer of public.issue_bus_screen_code. */
export interface BusScreenCode {
  code: string
  expiresAt: string
}

/** Reads issue_bus_screen_code's answer; null when it is not the expected shape. */
export function parseBusScreenCode(data: unknown): BusScreenCode | null {
  if (!data || typeof data !== 'object') return null
  const { code, expires_at: expiresAt } = data as Record<string, unknown>
  if (typeof code !== 'string' || !/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) return null
  if (typeof expiresAt !== 'string' || Number.isNaN(Date.parse(expiresAt))) return null
  return { code, expiresAt }
}

/** How long a code works (issue_bus_screen_code). */
export const CODE_MINUTES = 30

/**
 * Whole minutes until the code stops working, rounded up; 0 once it has.
 * At most CODE_MINUTES: the browser's clock may be a little behind the
 * database's.
 */
export function minutesLeft(expiresAt: string, now: Date): number {
  const ms = Date.parse(expiresAt) - now.getTime()
  return ms > 0 ? Math.min(CODE_MINUTES, Math.ceil(ms / 60_000)) : 0
}

/** The users that are bus screens, to leave out of driver lists. */
export function busScreenUsers(screens: readonly BusScreen[]): Set<string> {
  return new Set(screens.map(s => s.user_id))
}

/** The screen of one vehicle, if it has one (at most one per vehicle). */
export function screenOf(screens: readonly BusScreen[], vehicleId: string): BusScreen | null {
  return screens.find(s => s.vehicle_id === vehicleId) ?? null
}
