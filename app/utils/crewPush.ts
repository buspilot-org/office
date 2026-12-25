// Notifications on the crew's phones about their planned shifts (office#211,
// server#467). The database checks the same values.

/** Minutes before a planned shift; null = no reminder. */
export const CREW_REMINDER_MINUTES = [30, 60, 90, 120] as const

/** Shown when quiet hours are switched on, as the database's defaults. */
export const CREW_QUIET_DEFAULT = { from: '21:00', to: '06:00' } as const

/** Both ends given and different: they may go past midnight. */
export function quietHoursValid(from: string, to: string): boolean {
  const time = /^([01]\d|2[0-3]):[0-5]\d$/
  return time.test(from) && time.test(to) && from !== to
}
