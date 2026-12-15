import { describe, expect, it } from 'vitest'
import { busScreenUsers, minutesLeft, parseBusScreenCode, screenOf } from '../../app/utils/busScreen'

describe('bus screens (office#131)', () => {
  it('reads the code answer and refuses other shapes', () => {
    expect(parseBusScreenCode({ code: 'ABCD-EF23-4567', expires_at: '2026-12-15T10:30:00+00:00' }))
      .toEqual({ code: 'ABCD-EF23-4567', expiresAt: '2026-12-15T10:30:00+00:00' })
    expect(parseBusScreenCode(null)).toBeNull()
    expect(parseBusScreenCode('ABCD-EF23-4567')).toBeNull()
    expect(parseBusScreenCode({ code: 'ABCDEF234567', expires_at: '2026-12-15T10:30:00Z' })).toBeNull()
    expect(parseBusScreenCode({ code: 'ABCD-EF23-4567', expires_at: 'soon' })).toBeNull()
    expect(parseBusScreenCode({ code: 'ABCD-EF23-4567' })).toBeNull()
  })

  it('counts whole minutes left, rounded up, and 0 once expired', () => {
    const now = new Date('2026-12-15T10:00:00Z')
    expect(minutesLeft('2026-12-15T10:30:00Z', now)).toBe(30)
    expect(minutesLeft('2026-12-15T10:00:01Z', now)).toBe(1)
    expect(minutesLeft('2026-12-15T10:00:00Z', now)).toBe(0)
    expect(minutesLeft('2026-12-15T09:59:00Z', now)).toBe(0)
    // A browser clock behind the database's never shows more than 30.
    expect(minutesLeft('2026-12-15T10:30:20Z', now)).toBe(30)
  })

  it('finds screen users and the screen of a vehicle', () => {
    const screens = [
      { user_id: 'u1', vehicle_id: 'v1', created_at: '2026-12-15T00:00:00Z' },
      { user_id: 'u2', vehicle_id: 'v2', created_at: '2026-12-15T00:00:00Z' },
    ]
    expect([...busScreenUsers(screens)]).toEqual(['u1', 'u2'])
    expect(screenOf(screens, 'v2')?.user_id).toBe('u2')
    expect(screenOf(screens, 'v3')).toBeNull()
  })
})
