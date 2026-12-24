import { describe, expect, it } from 'vitest'
import type { EngineStatus, EngineVehicle, OpenShiftRow } from '../../app/utils/systemStatus'
import { buildStatusRows, engineBaseUrl, minutesAgo, serviceProblems } from '../../app/utils/systemStatus'

const service = { status: 'ok', positions: 'ok', database: 'ok', riderData: 'fresh', push: 'available' } as const

function engineOf(vehicles: EngineVehicle[]): EngineStatus {
  return { v: 1, generatedAt: '2026-12-01T22:30:00Z', service, vehicles }
}

const visible = { status: 'visible', reason: null, public: false, audiences: 1, members: 12, followers: 4 } as const
const due = { status: 'due', reason: null, forVehicle: 'own', tripInstanceId: 't1', kind: 'scheduled', routeShortName: 'A', startsAt: '2026-12-01T22:40:00Z' } as const

function shift(over: Partial<OpenShiftRow> = {}): OpenShiftRow {
  return {
    id: 's1',
    vehicle_id: 'v1',
    started_at: '2026-12-01T22:00:00Z',
    started_by: 'u1',
    shift_crew: [
      { user_id: 'u1', role: 'driver', left_at: null },
      { user_id: 'u2', role: 'assistant', left_at: null },
      { user_id: 'u3', role: 'assistant', left_at: '2026-12-01T22:10:00Z' },
    ],
    shift_check: null,
    ...over,
  }
}

describe('Buspilot itself', () => {
  it('working normally, or the engine\'s warnings worst first', () => {
    expect(serviceProblems(service, false)).toEqual([])
    expect(serviceProblems({ ...service, status: 'degraded', push: 'off', riderData: 'stale' }, false)).toEqual(['rider_data', 'push'])
    expect(serviceProblems({ ...service, status: 'degraded', positions: 'not_ready', database: 'unreachable' }, false)).toEqual(['not_ready', 'database'])
  })

  it('push in a dry run: its own message, not "push off"', () => {
    expect(serviceProblems({ ...service, push: 'dry_run' }, false)).toEqual(['push_dry_run'])
    expect(serviceProblems({ ...service, riderData: 'stale', push: 'dry_run' }, false)).toEqual(['rider_data', 'push_dry_run'])
  })

  it('unreachable when Office could not ask', () => {
    expect(serviceProblems(service, true)).toEqual(['unreachable'])
    expect(serviceProblems(null, false)).toEqual(['unreachable'])
    expect(serviceProblems(null, true, true)).toEqual(['signed_out'])
  })
})

describe('status rows', () => {
  const vehicles = [{ id: 'v1', name: '1号車' }, { id: 'v2', name: '2号車' }]

  it('a bus on shift, position just received, trip due, riders can see it: no problems', () => {
    const [r] = buildStatusRows([vehicles[0]!], [shift()], engineOf([
      { id: 'v1', followed: true, position: { status: 'received', receivedAt: null, fixAt: null, ageS: 20, from: 'this_shift' }, trip: due, riders: visible },
    ]))
    expect(r).toMatchObject({
      vehicleId: 'v1', known: true, riders: 'yes', problems: [],
      shifts: [{ id: 's1', driverId: 'u1', assistantIds: ['u2'] }],
      position: { status: 'received', ageS: 20 },
    })
  })

  it('a trip due without a recent position: call the crew (or nobody started a shift)', () => {
    const rows = buildStatusRows(vehicles, [shift()], engineOf([
      { id: 'v1', followed: true, position: { status: 'old', receivedAt: null, fixAt: null, ageS: 900, from: 'this_shift' }, trip: due, riders: visible },
      { id: 'v2', followed: true, position: { status: 'none', receivedAt: null, fixAt: null, ageS: null, from: null }, trip: { ...due, status: 'running' }, riders: visible },
    ]))
    expect(rows.find(r => r.vehicleId === 'v1')?.problems).toEqual(['no_position'])
    expect(rows.find(r => r.vehicleId === 'v2')?.problems).toEqual(['no_shift'])
  })

  it('a trip later today: no position needed yet, but riders\' visibility already counts', () => {
    const [r] = buildStatusRows([vehicles[0]!], [], engineOf([
      { id: 'v1', followed: true, position: { status: 'none', receivedAt: null, fixAt: null, ageS: null, from: null }, trip: { ...due, status: 'later' }, riders: { ...visible, status: 'not_visible', reason: 'no_members', members: 0 } },
    ]))
    expect(r?.riders).toBe('no')
    expect(r?.problems).toEqual(['riders_no_members'])
  })

  it('the crew\'s check with a warning; the first item from the result', () => {
    const [r] = buildStatusRows([vehicles[0]!], [shift({
      shift_check: [{ checked_at: '2026-12-01T22:05:00Z', status: 'warn', result: { v: 1, status: 'warn', items: { location: 'ok', battery: 'warn' }, first: 'battery' } }],
    })], engineOf([{ id: 'v1', followed: true, trip: { status: 'none', reason: 'no_trip_left_today' }, riders: { ...visible, status: 'no_trip' } }]))
    expect(r?.shifts[0]?.check).toEqual({ at: '2026-12-01T22:05:00Z', status: 'warn', first: 'battery', warnings: ['battery'] })
    expect(r?.problems).toEqual(['check_warn'])
    expect(r?.riders).toBe('no_trip')
  })

  it('two open shifts on one bus (office#189): both shown, oldest first, and no call to the crew about the position', () => {
    const engine = engineOf([
      { id: 'v1', followed: true, position: { status: 'old', receivedAt: null, fixAt: null, ageS: 900, from: 'this_shift' }, trip: due, riders: visible },
    ])
    const warn: OpenShiftRow['shift_check'] = { checked_at: '2026-12-01T22:05:00Z', status: 'warn', result: { v: 1, status: 'warn', items: { battery: 'warn' } } }
    const late = shift({ id: 's2', started_at: '2026-12-01T21:00:00Z', started_by: 'u5', shift_crew: [], tracking_device_id: 'p2', shift_check: warn })
    const first = shift({ tracking_device_id: 'p1' })
    for (const order of [[first, late], [late, first]]) {
      const [r] = buildStatusRows([vehicles[0]!], order, engine)
      expect(r?.shifts.map(s => [s.id, s.driverId, s.check?.status ?? null])).toEqual([['s2', 'u5', 'warn'], ['s1', 'u1', null]])
      expect(r?.problems).toEqual(['two_shifts', 'check_warn'])
    }
    // One person on two phones is not two drivers.
    expect(buildStatusRows([vehicles[0]!], [first, { ...late, started_by: 'u1', shift_check: null }], engine)[0]?.problems).toEqual(['one_driver_two_shifts'])
    // Only one phone sends: the engine follows it, so its silence is a problem as usual.
    expect(buildStatusRows([vehicles[0]!], [first, { ...late, tracking_device_id: null, shift_check: null }], engine)[0]?.problems).toEqual(['no_position'])
  })

  it('a trip any bus may run: no alarm on each idle bus; its riders problem once', () => {
    const any = { ...due, forVehicle: 'any' } as const
    const notVisible = { ...visible, status: 'not_visible', reason: 'no_members', members: 0 } as const
    const none = { status: 'none', receivedAt: null, fixAt: null, ageS: null, from: null } as const
    const rows = buildStatusRows(vehicles, [], engineOf([
      { id: 'v1', followed: true, position: none, trip: any, riders: notVisible },
      { id: 'v2', followed: true, position: none, trip: any, riders: notVisible },
    ]))
    expect(rows.find(r => r.vehicleId === 'v1')?.problems).toEqual(['riders_no_members'])
    expect(rows.find(r => r.vehicleId === 'v2')?.problems).toEqual([])
  })

  it('a bus whose phone stays in it: check the phone, not "start a shift"', () => {
    const [r] = buildStatusRows([{ id: 'v1', name: '1号車', sign_in_required: false }], [], engineOf([
      { id: 'v1', followed: true, position: { status: 'old', receivedAt: null, fixAt: null, ageS: 600, from: 'fixed_device' }, trip: due, riders: visible },
    ]))
    expect(r?.problems).toEqual(['no_position_bus_phone'])
  })

  it('the shown age is the older of arrival and fix', () => {
    const [r] = buildStatusRows([vehicles[0]!], [shift()], engineOf([
      { id: 'v1', followed: true, position: { status: 'old', receivedAt: null, fixAt: null, ageS: 5, fixAgeS: 900, from: 'this_shift' }, trip: { ...due, status: 'later' }, riders: visible },
    ]))
    expect(r?.position).toEqual({ status: 'old', ageS: 900 })
  })

  it('engine unreachable: vehicles and shifts still listed, nothing claimed', () => {
    const rows = buildStatusRows(vehicles, [shift()], null)
    expect(rows.map(r => [r.vehicleId, r.known, r.riders, r.position, r.problems])).toEqual([
      ['v1', false, 'unknown', null, []],
      ['v2', false, 'unknown', null, []],
    ])
  })

  it('buses with problems first, then by name', () => {
    const rows = buildStatusRows(vehicles, [], engineOf([
      { id: 'v2', followed: true, trip: { status: 'later', reason: null }, riders: { ...visible, status: 'not_visible', reason: 'no_audience', audiences: 0, members: 0 } },
    ]))
    expect(rows.map(r => r.vehicleId)).toEqual(['v2', 'v1'])
  })
})

describe('helpers', () => {
  it('minutes ago', () => {
    expect(minutesAgo(null)).toBeNull()
    expect(minutesAgo(59)).toBe(0)
    expect(minutesAgo(125)).toBe(2)
  })

  it('engine URL: explicit, else from the positions URL', () => {
    expect(engineBaseUrl('https://engine.example/', '')).toBe('https://engine.example')
    expect(engineBaseUrl('', 'https://engine.buspilot.org/v1/positions')).toBe('https://engine.buspilot.org')
    expect(engineBaseUrl('', 'http://10.0.2.2:8787/v1/positions/')).toBe('http://10.0.2.2:8787')
    expect(engineBaseUrl('', 'https://traccar.example:5055')).toBe('')
    expect(engineBaseUrl('', '')).toBe('')
  })
})
