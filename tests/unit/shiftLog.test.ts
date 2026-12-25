import { describe, expect, it } from 'vitest'
import {
  awaitingConfirmation,
  changesOf,
  chunked,
  csvField,
  dateRange,
  daysBefore,
  formatAnswer,
  formatDateTime,
  namesFromRecords,
  readAnswers,
  recordOnBusScreen,
  reusedAlcoholCheck,
  recordsCsv,
  shiftsCsv,
  sortedCrew,
  toCsv,
  tripsInShift,
  vehicleSegments,
} from '../../app/utils/shiftLog'
import type { CsvContext, RecordRow, ShiftRow, VehicleChangeRow } from '../../app/utils/shiftLog'
import { personLabel } from '../../app/utils/drivers'

const TZ = 'Asia/Tokyo'
const LABELS = { yes: 'Yes', no: 'No', photos: (n: number) => `${n} photos`, pick: (v: unknown) => (v as { en?: string } | null)?.en ?? '' }

const ctx: CsvContext = {
  timeZone: TZ,
  locale: 'en',
  languages: ['ja', 'en'],
  name: id => (id ? `N:${id}` : ''),
  t: key => key,
  answer: LABELS,
  optionLabel: (value, key) => (key === 'method' && value === 'video' ? 'Video call' : null),
}

function record(over: Partial<RecordRow> = {}): RecordRow {
  return {
    id: 'r1',
    checklist_id: 'c1',
    checklist_name: { ja: '乗務前アルコールチェック', en: 'Alcohol check before driving' },
    template: 'alcohol_check',
    template_kind: 'full',
    cleared_by_record_id: null,
    moment: 'shift_start',
    shift_id: 's1',
    vehicle_name: 'Bus 1',
    user_id: 'u1',
    user_name: 'Tanaka',
    answers: [
      { item_id: 'c', key: 'checked_by', label: { ja: '確認者', en: 'Checked by' }, kind: 'text', value: 'Sato', ok: true },
      { item_id: 'm', key: 'method', label: { en: 'Method' }, kind: 'choice', value: 'video', ok: true },
      { item_id: 'r', key: 'reading', label: { en: 'Reading (mg/L)' }, kind: 'number', value: -0.5, ok: true },
      { item_id: 'd', key: 'alcohol_detected', label: { en: 'Alcohol detected' }, kind: 'yes_no', value: false, ok: true },
    ],
    passed: true,
    blocking_failed: false,
    checked_at: '2026-11-28T22:35:00Z',
    confirmed_by: null,
    confirmed_at: null,
    device_id: null,
    ...over,
  }
}

const shift: ShiftRow = {
  id: 's1',
  vehicle_id: 'v1',
  vehicle_name: 'Bus 1',
  started_at: '2026-11-28T22:40:00Z',
  started_by: 'u1',
  ended_at: '2026-11-29T03:00:00Z',
  ended_how: 'automatic',
  ended_by: null,
  takeover_of: null,
  tracking_device_id: null,
  shift_crew: [
    { user_id: 'u2', role: 'assistant', tracking: false, joined_at: '2026-11-28T22:45:00Z', left_at: null },
    { user_id: 'u1', role: 'driver', tracking: true, joined_at: '2026-11-28T22:40:00Z', left_at: null },
  ],
}

describe('answers', () => {
  it('reads records defensively', () => {
    expect(readAnswers(null)).toEqual([])
    expect(readAnswers([null, 3, { kind: 'yes_no', value: true }])).toEqual([
      { item_id: null, key: null, label: undefined, kind: 'yes_no', value: true, ok: true },
    ])
    expect(readAnswers([{ ok: false }])[0]!.ok).toBe(false)
  })

  it('formats by kind', () => {
    const [checkedBy, method, reading, detected] = readAnswers(record().answers)
    expect(formatAnswer(checkedBy!, LABELS)).toBe('Sato')
    expect(formatAnswer(method!, LABELS, ctx.optionLabel)).toBe('Video call')
    expect(formatAnswer(method!, LABELS)).toBe('video')
    expect(formatAnswer(reading!, LABELS)).toBe('-0.5')
    expect(formatAnswer(detected!, LABELS)).toBe('No')
    const photo = (value: unknown) => formatAnswer({ item_id: null, key: null, label: {}, kind: 'photo', value, ok: true }, LABELS)
    expect(photo(['p1', 'p2'])).toBe('2 photos')
    expect(photo([])).toBe('0 photos')
    expect(photo(null)).toBe('')
    // The label the option had when it was answered wins (server#32).
    const [choice] = readAnswers([{ key: 'method', label: {}, kind: 'choice', value: 'video', value_label: { en: 'By video' } }])
    expect(formatAnswer(choice!, LABELS, ctx.optionLabel)).toBe('By video')
    expect(formatAnswer({ item_id: null, key: null, label: {}, kind: 'text', value: null, ok: true }, LABELS)).toBe('')
  })
})

describe('shift log', () => {
  it('takes names from the newest record', () => {
    const names = namesFromRecords([
      { user_id: 'u1', user_name: 'Old', checked_at: '2026-11-01T00:00:00Z' },
      { user_id: 'u1', user_name: 'New', checked_at: '2026-11-02T00:00:00Z' },
      { user_id: 'u2', user_name: '  ', checked_at: '2026-11-02T00:00:00Z' },
      { user_id: null, user_name: 'Gone', checked_at: '2026-11-02T00:00:00Z' },
    ])
    expect([...names]).toEqual([['u1', 'New']])
    const labels = { you: 'You', driver: 'Driver', unknown: 'Unknown' }
    expect(personLabel('u1', names, null, labels)).toBe('New')
    expect(personLabel('u1', names, 'u1', labels)).toBe('New (You)')
    expect(personLabel('abcdef1234', names, null, labels)).toBe('Driver abcdef12')
    expect(personLabel(null, names, null, labels)).toBe('Unknown')
  })

  it('finds the trips the vehicle started during the shift', () => {
    const trips = [
      { id: 'before', vehicle_id: 'v1', started_at: '2026-11-28T22:00:00Z', ended_at: null },
      { id: 't2', vehicle_id: 'v1', started_at: '2026-11-29T01:00:00Z', ended_at: null },
      { id: 't1', vehicle_id: 'v1', started_at: '2026-11-28T23:00:00Z', ended_at: null },
      { id: 'other', vehicle_id: 'v2', started_at: '2026-11-28T23:00:00Z', ended_at: null },
      { id: 'never', vehicle_id: 'v1', started_at: null, ended_at: null },
      { id: 'after', vehicle_id: 'v1', started_at: '2026-11-29T04:00:00Z', ended_at: null },
    ]
    expect(tripsInShift(shift, trips).map(t => t.id)).toEqual(['t1', 't2'])
    // An open shift runs until now.
    const open = { ...shift, ended_at: null }
    expect(tripsInShift(open, trips, new Date('2026-11-29T05:00:00Z')).map(t => t.id)).toEqual(['t1', 't2', 'after'])
    expect(tripsInShift({ ...shift, vehicle_id: null }, trips)).toEqual([])
  })

  it('lists failed checks nobody confirmed', () => {
    const list = [
      record({ id: 'ok' }),
      record({ id: 'failed', passed: false }),
      record({ id: 'done', passed: false, confirmed_at: '2026-11-29T00:00:00Z' }),
    ]
    expect(awaitingConfirmation(list).map(r => r.id)).toEqual(['failed'])
  })

  it('puts the driver first', () => {
    expect(sortedCrew(shift.shift_crew).map(c => c.user_id)).toEqual(['u1', 'u2'])
  })

  it('works with local dates', () => {
    expect(formatDateTime('2026-11-28T22:40:00Z', TZ)).toBe('2026-11-29 07:40')
    expect(formatDateTime(null, TZ)).toBe('')
    expect(dateRange('2026-11-23', '2026-11-29', TZ)).toEqual({
      start: '2026-11-22T15:00:00.000Z',
      end: '2026-11-29T15:00:00.000Z',
    })
    expect(daysBefore('2026-12-03', 6)).toBe('2026-11-27')
    expect(daysBefore('2026-03-01', 1)).toBe('2026-02-28')
  })
})

describe('CSV', () => {
  it('quotes and defuses formulas', () => {
    expect(csvField('a,b')).toBe('"a,b"')
    expect(csvField('say "hi"')).toBe('"say ""hi"""')
    expect(csvField('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"')
    expect(csvField('-1')).toBe('\'-1')
    expect(csvField(-1)).toBe('-1')
    expect(csvField(null)).toBe('')
    expect(toCsv([['a', 1], ['b', true]])).toBe('a,1\r\nb,true\r\n')
  })

  it('exports one row per shift', () => {
    const csv = shiftsCsv([shift], [{ id: 't1', vehicle_id: 'v1', started_at: '2026-11-28T23:00:00Z', ended_at: null, label: '08:00 A' }], ctx)
    const [header, row] = csv.trim().split('\r\n')
    expect(header).toBe('csv.vehicle,csv.busChanges,csv.startedAt (Asia/Tokyo),csv.endedAt (Asia/Tokyo),csv.endedHow,csv.driver,csv.driverId,csv.busScreen,csv.startedOffline,csv.assistants,csv.assistantIds,csv.tracking,csv.trips,csv.handover,csv.handoverId')
    expect(row).toBe('Bus 1,,2026-11-29 07:40,2026-11-29 12:00,endedHow.automatic,N:u1,u1,csv.no,csv.no,N:u2,u2,csv.yes,08:00 A,,')
    // A handover names the person who handed over, with their ID (office#109).
    const next: ShiftRow = { ...shift, id: 's2', takeover_of: 's1', shift_crew: [{ user_id: 'u3', role: 'driver', tracking: false, joined_at: shift.ended_at!, left_at: null }] }
    const rows = shiftsCsv([next, shift], [], ctx).trim().split('\r\n')
    expect(rows[1]!.endsWith(',N:u1,u1')).toBe(true)
    // The earlier shift lies before the period: plain words, not "unknown", and no ID.
    expect(shiftsCsv([next], [], ctx).trim().split('\r\n')[1]!.endsWith(',shifts.tookOver,')).toBe(true)
    // The driver changed during the earlier shift: the last one handed over.
    const changed: ShiftRow = { ...shift, shift_crew: [
      ...shift.shift_crew,
      { user_id: 'u5', role: 'driver', tracking: false, joined_at: '2026-11-29T01:00:00Z', left_at: null },
    ] }
    expect(shiftsCsv([next, changed], [], ctx).trim().split('\r\n')[1]!.endsWith(',N:u5,u5')).toBe(true)
    // No driver crew: who started it.
    const noCrew: ShiftRow = { ...shift, started_by: 'u7', shift_crew: [] }
    expect(shiftsCsv([next, noCrew], [], ctx).trim().split('\r\n')[1]!.endsWith(',N:u7,u7')).toBe(true)
  })

  it('lists several assistants with their IDs in the same order', () => {
    const two: ShiftRow = { ...shift, shift_crew: [
      ...shift.shift_crew,
      { user_id: 'u4', role: 'assistant', tracking: false, joined_at: '2026-11-29T02:00:00Z', left_at: null },
    ] }
    const row = shiftsCsv([two], [], ctx).trim().split('\r\n')[1]!
    expect(row).toContain(',N:u2 / N:u4,u2 / u4,')
  })

  it('exports checklist records with one column per question', () => {
    const failed = record({
      id: 'r2',
      passed: false,
      blocking_failed: true,
      confirmed_by: 'u9',
      confirmed_at: '2026-11-29T00:00:00Z',
      answers: [
        { item_id: 'd', key: 'alcohol_detected', label: { en: 'Alcohol detected' }, kind: 'yes_no', value: true, ok: false },
        { item_id: 'x', key: null, label: { en: 'Note' }, kind: 'text', value: 'checked, ok', ok: true },
      ],
    })
    const lines = recordsCsv([record(), failed], ctx).trim().split('\r\n')
    expect(lines[0]).toBe('csv.checkedAt (Asia/Tokyo),csv.checklist,csv.moment,csv.vehicle,csv.person,csv.personId,csv.busScreenAnswered,csv.result,csv.failedItems,csv.confirmedBy,csv.confirmedById,csv.confirmedAt (Asia/Tokyo),Checked by,Method,Reading (mg/L),Alcohol detected,Note')
    expect(lines[1]).toBe('2026-11-29 07:35,Alcohol check before driving,moment.shift_start,Bus 1,Tanaka,u1,csv.no,checks.passed,,,,,Sato,Video call,-0.5,No,')
    expect(lines[2]).toBe('2026-11-29 07:35,Alcohol check before driving,moment.shift_start,Bus 1,Tanaka,u1,csv.no,checks.failed,Alcohol detected,N:u9,u9,2026-11-29 09:00,,,,Yes,"checked, ok"')
  })

  it('tells a short "no" the person can still clear from other failed checks', async () => {
    const { canAnswerAgain, answeredAgain } = await import('../../app/utils/shiftLog')
    const no = { key: 'no_alcohol', label: {}, kind: 'yes_no', value: false, ok: false }
    const reading = { key: 'reading', label: {}, kind: 'number', value: 0.1, ok: false }
    const short = record({ template_kind: 'short', passed: false, blocking_failed: true, confirmed_by: null, confirmed_at: null, answers: [no] })
    expect(canAnswerAgain(short)).toBe(true)
    expect(canAnswerAgain({ ...short, answers: [no, reading] })).toBe(false)
    expect(canAnswerAgain({ ...short, template_kind: 'full' })).toBe(false)
    expect(canAnswerAgain({ ...short, moment: 'shift_end' })).toBe(false)
    expect(canAnswerAgain({ ...short, confirmed_at: '2026-11-29T00:00:00Z' })).toBe(false)
    // Answered again, also when the clearing run is gone.
    expect(answeredAgain({ ...short, cleared_by_record_id: 'r2', confirmed_by: 'u1' })).toBe(true)
    expect(answeredAgain({ ...short, user_id: 'u1', confirmed_by: 'u1' })).toBe(true)
    expect(answeredAgain({ ...short, user_id: 'u1', confirmed_by: 'u9' })).toBe(false)
  })

  it('marks shifts started without signal (office#189)', () => {
    const [header, row] = shiftsCsv([{ ...shift, started_offline: true }], [], ctx).trim().split('\r\n')
    expect(header).toContain(',csv.busScreen,csv.startedOffline,csv.assistants,')
    expect(row).toContain(',N:u1,u1,csv.no,csv.yes,N:u2,u2,')
  })

  it('marks shifts started on a bus screen (office#134)', () => {
    const [, row] = shiftsCsv([{ ...shift, bus_screen: true }], [], ctx).trim().split('\r\n')
    expect(row).toContain(',N:u1,u1,csv.yes,csv.no,N:u2,u2,')
  })

  it('marks records answered on a bus screen, also a failed one with no shift (office#134)', () => {
    const screen = 'bps-0123456789abcdef0123456789abcdef'
    const lines = recordsCsv([
      record({ device_id: screen }),
      record({ device_id: 'phone-123' }),
      record({ shift_id: null, passed: false, blocking_failed: true, device_id: screen }),
    ], ctx).trim().split('\r\n')
    expect(lines[1]).toContain(',Tanaka,u1,csv.yes,checks.passed,')
    expect(lines[2]).toContain(',Tanaka,u1,csv.no,checks.passed,')
    expect(lines[3]).toContain(',Tanaka,u1,csv.yes,checks.failed,')
    expect(recordOnBusScreen({ device_id: screen })).toBe(true)
    expect(recordOnBusScreen({ device_id: 'phone-123' })).toBe(false)
    expect(recordOnBusScreen({ device_id: null })).toBe(false)
  })

  it('names a choice by the label kept with the answer, and counts photos (server#32)', () => {
    const [, line] = recordsCsv([record({ answers: [
      { item_id: 'i1', key: null, label: { en: 'Fuel' }, kind: 'choice', value: 'opt1', value_label: { en: 'Half full' }, ok: true },
      { item_id: 'i2', key: null, label: { en: 'Marks' }, kind: 'photo', value: [], ok: true },
    ] })], ctx).trim().split('\r\n')
    expect(line).toContain('Half full')
    expect(line).not.toContain('opt1')
    expect(line).toMatch(/,0 photos$/)
  })

  it('says a short check was answered again, not confirmed by someone', () => {
    const cleared = record({ passed: false, blocking_failed: true, confirmed_by: 'u1', confirmed_at: '2026-11-29T00:00:00Z', cleared_by_record_id: 'r2', answers: [] })
    const [, line] = recordsCsv([cleared], ctx).trim().split('\r\n')
    expect(line).toContain(',checks.answeredAgainCsv,u1,2026-11-29 09:00')
    expect(line).not.toContain('N:u1')
  })
})

describe('phone setup QR code', async () => {
  const { isSecretKey, phoneSetupPayload, positionsUrlFrom } = await import('../../app/utils/phoneSetup')
  const base = {
    supabaseUrl: 'https://abc.supabase.co',
    supabaseKey: 'sb_publishable_x',
    positionsUrl: 'https://engine.buspilot.org/v1/positions',
    operatorId: 'd0000000-0000-4000-8000-000000000001',
    operatorName: 'さくら幼稚園',
    phone: 'personal' as const,
  }

  it('builds the v1 payload', () => {
    const r = phoneSetupPayload(base)
    expect(r).toEqual({ localOnly: false, payload: expect.any(String) })
    // The key stays traccarUrl (payload v1, vehicle-app#29); the value is
    // the engine's position URL.
    const { positionsUrl, ...rest } = base
    expect(JSON.parse((r as { payload: string }).payload)).toEqual({ t: 'buspilot-setup', v: 1, ...rest, traccarUrl: positionsUrl })
  })

  it('holds the one-time code only for a shared phone that gets one', () => {
    const payload = (input: Parameters<typeof phoneSetupPayload>[0]) => JSON.parse((phoneSetupPayload(input) as { payload: string }).payload)
    expect(payload({ ...base, phone: 'shelf', phoneCode: 'ABCD-EFGH-JK23' })).toMatchObject({ v: 1, phone: 'shelf', phoneCode: 'ABCD-EFGH-JK23' })
    expect(payload({ ...base, phone: 'shelf' })).not.toHaveProperty('phoneCode')
    expect(payload(base)).not.toHaveProperty('phoneCode')
  })

  it('takes the position URL, else the old Traccar setting', () => {
    expect(positionsUrlFrom({ positionsUrl: ' https://engine.buspilot.org/v1/positions ', traccarUrl: 'https://old.example.org:5055' })).toBe('https://engine.buspilot.org/v1/positions')
    expect(positionsUrlFrom({ positionsUrl: '', traccarUrl: 'https://old.example.org:5055' })).toBe('https://old.example.org:5055')
    expect(positionsUrlFrom({ positionsUrl: '  ' })).toBe('')
    expect(positionsUrlFrom({ positionsUrl: 5 })).toBe('')
  })

  it('refuses what the app refuses', () => {
    expect(phoneSetupPayload({ ...base, positionsUrl: ' ' })).toEqual({ problem: 'positionsMissing' })
    expect(phoneSetupPayload({ ...base, positionsUrl: 'http://engine.example.org/v1/positions' })).toEqual({ problem: 'badUrl' })
    expect(phoneSetupPayload({ ...base, supabaseKey: 'sb_secret_abc' })).toEqual({ problem: 'secretKey' })
    const payload = btoa(JSON.stringify({ role: 'service_role' })).replace(/=+$/, '')
    expect(isSecretKey(`eyJhbGciOiJIUzI1NiJ9.${payload}.sig`)).toBe(true)
    expect(isSecretKey(`eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ role: 'anon' }))}.sig`)).toBe(false)
  })

  it('marks a local stack and caps the name', () => {
    const r = phoneSetupPayload({ ...base, supabaseUrl: 'http://127.0.0.1:55321', positionsUrl: 'http://localhost:8787/v1/positions', operatorName: 'あ'.repeat(120) })
    expect('localOnly' in r && r.localOnly).toBe(true)
    expect(JSON.parse((r as { payload: string }).payload).operatorName).toHaveLength(100)
  })
})

describe('tracker', async () => {
  const { hasTracker, VEHICLE_COLUMNS } = await import('../../app/utils/tracker')
  it('never asks for the device ID: the server refuses the whole read (server#52)', () => {
    expect(VEHICLE_COLUMNS).not.toMatch(/traccar_device_id|\*/)
  })
  it('is a vehicle without sign-in, or one with a bus phone or tracker', () => {
    expect(hasTracker({ sign_in_required: false }, null)).toBe(true)
    expect(hasTracker({ sign_in_required: true }, { vehicle_id: 'v1', is_bus_phone: true, tracker_id: null })).toBe(true)
    expect(hasTracker({ sign_in_required: true }, { vehicle_id: 'v1', is_bus_phone: false, tracker_id: '23273424' })).toBe(true)
    expect(hasTracker({ sign_in_required: true }, null)).toBe(false)
  })
})

describe('bus changes (office#39)', () => {
  // Bus 2 from 07:40, changed to Bus 1 at 07:52 by Sato, back to Bus 2 at 10:00.
  const changed: ShiftRow = { ...shift, vehicle_id: 'v2', vehicle_name: 'Bus 2' }
  const change = (over: Partial<VehicleChangeRow>): VehicleChangeRow => ({
    id: 'c1', shift_id: 's1', from_vehicle_id: 'v2', from_vehicle_name: 'Bus 2', to_vehicle_id: 'v1', to_vehicle_name: 'Bus 1',
    changed_at: '2026-11-28T22:52:00Z', changed_by: 'u9', takeover_of: null, ...over,
  })
  const changes = [
    change({ id: 'c2', from_vehicle_id: 'v1', from_vehicle_name: 'Bus 1', to_vehicle_id: 'v2', to_vehicle_name: 'Bus 2', changed_at: '2026-11-29T01:00:00Z' }),
    change({}),
    change({ id: 'other', shift_id: 's9' }),
  ]

  it('lists a shift\'s changes oldest first', () => {
    expect(changesOf('s1', changes).map(c => c.id)).toEqual(['c1', 'c2'])
    expect(changesOf('s2', changes)).toEqual([])
  })

  it('splits the shift into stretches per bus', () => {
    expect(vehicleSegments(changed, changes)).toEqual([
      { vehicle_id: 'v2', vehicle_name: 'Bus 2', from: shift.started_at, to: '2026-11-28T22:52:00Z' },
      { vehicle_id: 'v1', vehicle_name: 'Bus 1', from: '2026-11-28T22:52:00Z', to: '2026-11-29T01:00:00Z' },
      { vehicle_id: 'v2', vehicle_name: 'Bus 2', from: '2026-11-29T01:00:00Z', to: shift.ended_at },
    ])
    // No changes: the shift's bus throughout.
    expect(vehicleSegments(shift, [])).toEqual([{ vehicle_id: 'v1', vehicle_name: 'Bus 1', from: shift.started_at, to: shift.ended_at }])
    // Open shift: the last stretch has no end.
    expect(vehicleSegments({ ...changed, ended_at: null }, changes).at(-1)!.to).toBeNull()
  })

  it('puts each trip with the bus of its stretch', () => {
    const trip = (id: string, vehicle: string, at: string) => ({ id, vehicle_id: vehicle, started_at: at, ended_at: null })
    const trips = [
      trip('a', 'v2', '2026-11-28T22:45:00Z'), // Bus 2 before the change: in
      trip('b', 'v1', '2026-11-28T22:45:00Z'), // Bus 1 before the change: out
      trip('c', 'v1', '2026-11-28T22:52:00Z'), // Bus 1 at the change: in
      trip('d', 'v2', '2026-11-28T23:30:00Z'), // Bus 2 while on Bus 1: out
      trip('e', 'v2', '2026-11-29T02:00:00Z'), // Bus 2 after changing back: in
      trip('f', 'v2', '2026-11-29T03:00:00Z'), // at the end of the shift: in
    ]
    expect(tripsInShift(changed, trips, new Date(), changes).map(t => t.id)).toEqual(['a', 'c', 'e', 'f'])
    // Without changes, as before: the shift's bus for the whole shift.
    expect(tripsInShift(changed, trips).map(t => t.id)).toEqual(['a', 'd', 'e', 'f'])
    // The CSV uses the same stretches.
    const labelled = trips.map(t => ({ ...t, label: t.id }))
    const csvRow = shiftsCsv([changed], labelled, ctx, changes).trim().split('\r\n')[1]!
    expect(csvRow).toContain(',a / c / e / f,')
    // The vehicle column has the changes next to it, so other buses' trips make sense.
    expect(csvRow.startsWith('Bus 2,07:52 Bus 2 → Bus 1 / 10:00 Bus 1 → Bus 2,')).toBe(true)
  })

  it('keeps deleted buses by name and runs an open shift until now', () => {
    const gone = [change({ from_vehicle_id: null, from_vehicle_name: 'Old bus' })]
    const open: ShiftRow = { ...shift, ended_at: null, ended_how: null }
    const segs = vehicleSegments(open, gone)
    expect(segs.map(x => [x.vehicle_id, x.vehicle_name, x.to])).toEqual([[null, 'Old bus', '2026-11-28T22:52:00Z'], ['v1', 'Bus 1', null]])
    const trips = [
      { id: 'x', vehicle_id: null, started_at: '2026-11-28T22:45:00Z', ended_at: null },
      { id: 'y', vehicle_id: 'v1', started_at: '2026-11-29T05:00:00Z', ended_at: null },
      { id: 'z', vehicle_id: 'v1', started_at: '2026-11-29T07:00:00Z', ended_at: null },
    ]
    expect(tripsInShift(open, trips, new Date('2026-11-29T06:00:00Z'), gone).map(t => t.id)).toEqual(['y'])
  })

  it('finds the alcohol check reused from the driver\'s earlier shift', () => {
    const alcohol = (over: Partial<RecordRow>) => record({ id: 'a1', shift_id: 's0', checked_at: '2026-11-28T22:00:00Z', ...over })
    const later: ShiftRow = { ...shift, id: 's2', started_at: '2026-11-28T22:40:00Z', started_by: 'u1' }
    expect(reusedAlcoholCheck(later, [alcohol({})])?.id).toBe('a1')
    // The newest one counts.
    expect(reusedAlcoholCheck(later, [alcohol({}), alcohol({ id: 'a2', checked_at: '2026-11-28T22:20:00Z' })])?.id).toBe('a2')
    // Not when the shift has its own, nor for older than an hour, another
    // person, a failed one, an unlinked one, or one after the start.
    expect(reusedAlcoholCheck(later, [alcohol({}), alcohol({ id: 'own', shift_id: 's2' })])).toBeNull()
    expect(reusedAlcoholCheck(later, [alcohol({ checked_at: '2026-11-28T21:40:00Z' })])).toBeNull()
    expect(reusedAlcoholCheck(later, [alcohol({ user_id: 'u2' })])).toBeNull()
    expect(reusedAlcoholCheck(later, [alcohol({ blocking_failed: true, passed: false })])).toBeNull()
    expect(reusedAlcoholCheck(later, [alcohol({ shift_id: null })])).toBeNull()
    expect(reusedAlcoholCheck(later, [alcohol({ checked_at: '2026-11-28T22:41:00Z' })])).toBeNull()
    expect(reusedAlcoholCheck(later, [alcohol({ template: null })])).toBeNull()
    expect(reusedAlcoholCheck({ ...later, started_by: null }, [alcohol({})])).toBeNull()
    // As the server: only from a shift the person ended themself, and no
    // failed blocking check of theirs since.
    const earlier = (over: Partial<ShiftRow>): ShiftRow => ({ ...shift, id: 's0', ended_at: '2026-11-28T22:30:00Z', ended_how: 'by_hand', ended_by: 'u1', ...over })
    expect(reusedAlcoholCheck(later, [alcohol({})], [earlier({})])?.id).toBe('a1')
    expect(reusedAlcoholCheck(later, [alcohol({})], [earlier({ ended_how: 'takeover', ended_by: 'u2' })])).toBeNull()
    expect(reusedAlcoholCheck(later, [alcohol({})], [earlier({ ended_by: 'u9' })])).toBeNull()
    expect(reusedAlcoholCheck(later, [alcohol({})], [earlier({ ended_at: null, ended_how: null })])).toBeNull()
    const failedSince = alcohol({ id: 'f', shift_id: null, passed: false, blocking_failed: true, checked_at: '2026-11-28T22:10:00Z' })
    expect(reusedAlcoholCheck(later, [alcohol({}), failedSince], [earlier({})])).toBeNull()
  })

  it('splits IDs into groups', () => {
    expect(chunked([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(chunked([], 2)).toEqual([])
  })
})
