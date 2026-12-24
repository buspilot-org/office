import { describe, expect, it } from 'vitest'
import { lateState, listedLate } from '../../app/utils/crewMessages'

const m = (sent: boolean, ended_how: string | null) => ({ sent_at: sent ? '2026-12-24T00:00:20Z' : null, ended_at: ended_how ? '2026-12-24T00:05:00Z' : null, ended_how })

describe('late messages', () => {
  it.each([
    [false, null, 'waiting'], [true, null, 'sent'], [true, 'withdrawn', 'withdrawn'], [true, 'replaced', 'replaced'], [true, 'trip_over', 'tripOver'],
    // Whatever ended it: riders never got it.
    [false, 'not_sent', 'notSent'], [false, 'trip_over', 'notSent'],
  ] as const)('sent %s, ended %s: %s', (sent, how, state) => {
    expect(lateState(m(sent, how))).toBe(state)
    expect(listedLate(m(sent, how))).toBe(true)
  })
  it('does not list one that was stopped or replaced before it went out', () => {
    expect(listedLate(m(false, 'undone'))).toBe(false)
    expect(listedLate(m(false, 'replaced'))).toBe(false)
  })
})
