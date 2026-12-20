// How long an operator keeps its records (office#150, server#309): whole
// days from 30 to 1830, as the database checks.

export const RETENTION_MIN_DAYS = 30
export const RETENTION_MAX_DAYS = 1830
export const SHIFT_LOG_DEFAULT_DAYS = 365
export const TRIP_TRACK_DEFAULT_DAYS = 180

/** The value as days, or null when it is not a whole number in range. */
export function retentionDays(value: string | number | null | undefined): number | null {
  const text = String(value ?? '').trim()
  if (!/^\d+$/.test(text)) return null
  const days = Number(text)
  return days >= RETENTION_MIN_DAYS && days <= RETENTION_MAX_DAYS ? days : null
}
