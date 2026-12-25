import { describe, expect, it } from 'vitest'
import { decisionError, driveState, FAR_FROM_LINE_M, parseProposedLine, planDriveError, stopFit } from '../../app/utils/routeRecording'

// The line of a pattern from one drive (office#219, server#488).
const answer = {
  id: 'r1',
  line: { type: 'LineString', coordinates: [[135.1, 34.7], [135.2, 34.7]] },
  length_m: 1200,
  stops: [{ sequence: 1, stop_id: 's1', dist_m: 0, off_m: 4 }, { sequence: 2, stop_id: 's2', dist_m: null, off_m: null }],
  problem: 'stops_missed',
  pattern_ids: ['p1', 'p2'],
  version: 'v1',
}

describe('parseProposedLine', () => {
  it('reads the line, the stops and the version', () => {
    expect(parseProposedLine(answer)).toEqual({
      line: [[135.1, 34.7], [135.2, 34.7]],
      lengthM: 1200,
      stops: [{ sequence: 1, stopId: 's1', distM: 0, offM: 4 }, { sequence: 2, stopId: 's2', distM: null, offM: null }],
      problem: 'stops_missed',
      patternIds: ['p1', 'p2'],
      version: 'v1',
    })
  })
  it('has no line without a usable track, and refuses what it cannot read', () => {
    expect(parseProposedLine({ ...answer, line: null, length_m: null, problem: 'no_track' })).toMatchObject({ line: null, lengthM: null, problem: 'no_track' })
    expect(parseProposedLine(null)).toBeNull()
    expect(parseProposedLine({ ...answer, version: undefined })).toBeNull()
  })
})

describe('stopFit', () => {
  const stop = (distM: number | null, offM: number | null) => ({ sequence: 1, stopId: 's', distM, offM })
  it('points out a stop the server still takes as reached', () => {
    expect(stopFit(stop(900, 65), true)).toBe('far')
    expect(stopFit(stop(900, FAR_FROM_LINE_M), true)).toBe('far')
    expect(stopFit(stop(900, FAR_FROM_LINE_M - 1), true)).toBe('near')
    expect(stopFit(stop(0, 0), true)).toBe('near')
  })
  it('a stop without a place on the line was missed; without a line nobody can tell', () => {
    expect(stopFit(stop(null, null), true)).toBe('missed')
    expect(stopFit(stop(null, null), false)).toBe('unknown')
  })
})

describe('driveState', () => {
  const trip = (status: 'planned' | 'active', service_date: string) => ({ trip: { id: 't', status, service_date, vehicle_id: 'v' } })
  it('a day that is over without a drive is missed, one that runs past midnight is not', () => {
    expect(driveState(trip('planned', '2026-12-25'), '2026-12-25')).toBe('planned')
    expect(driveState(trip('planned', '2026-12-24'), '2026-12-25')).toBe('missed')
    expect(driveState(trip('active', '2026-12-24'), '2026-12-25')).toBe('active')
  })
})

describe('refusals', () => {
  it('of a decision', () => {
    expect(decisionError({ code: '40001' })).toBe('changed')
    expect(decisionError({ code: '23514' })).toBe('changed')
    expect(decisionError({ code: '55006' })).toBe('running')
    expect(decisionError({ code: '55000', message: 'pattern archived' })).toBe('archived')
    expect(decisionError({ code: '55000', message: 'the recording is not waiting for a decision (converted)' })).toBe('decided')
    expect(decisionError({ code: '42501' })).toBe('notAllowed')
    expect(decisionError(new Error('offline'))).toBeNull()
    expect(decisionError(null)).toBeNull()
  })
  it('of a new drive; limits keep their own message', () => {
    expect(planDriveError({ code: 'P0002', message: 'pattern not found' })).toBe('gone')
    expect(planDriveError({ code: 'P0002', message: 'vehicle not found' })).toBe('busGone')
    expect(planDriveError({ code: '55000', message: 'pattern archived' })).toBe('archived')
    expect(planDriveError({ code: '22023', message: 'the pattern needs at least two stops' })).toBe('tooFew')
    expect(planDriveError({ code: '42501' })).toBe('notAllowed')
    expect(planDriveError({ code: '54000', hint: 'limit:live_trips_per_day:200' })).toBeNull()
    expect(planDriveError({ code: '22023', message: 'something else' })).toBeNull()
  })
})
