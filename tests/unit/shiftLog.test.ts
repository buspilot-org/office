import { describe, expect, it } from 'vitest'
import {
  awaitingConfirmation,
  csvField,
  dateRange,
  daysBefore,
  formatAnswer,
  formatDateTime,
  namesFromRecords,
  readAnswers,
  recordOnBusScreen,
  recordsCsv,
  shiftsCsv,
  sortedCrew,
  toCsv,
  tripsInShift,
} from '../../app/utils/shiftLog'
import type { CsvContext, RecordRow, ShiftRow } from '../../app/utils/shiftLog'
import { personLabel } from '../../app/utils/drivers'

const TZ = 'Asia/Tokyo'
const LABELS = { yes: 'Yes', no: 'No', photo: 'Photo' }

const ctx: CsvContext = {
  timeZone: TZ,
  locale: 'en',
  languages: ['ja', 'en'],
  name: id => (id ? `N:${id}` : ''),
  t: key => key,
  answer: LABELS,
  optionLabel: (itemId, value) => (itemId === 'm' && value === 'video' ? 'Video call' : null),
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
    expect(formatAnswer({ item_id: null, key: null, label: {}, kind: 'photo', value: 'op/1.jpg', ok: true }, LABELS)).toBe('Photo')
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
    expect(header).toBe('csv.vehicle,csv.startedAt (Asia/Tokyo),csv.endedAt (Asia/Tokyo),csv.endedHow,csv.driver,csv.driverId,csv.busScreen,csv.assistants,csv.assistantIds,csv.tracking,csv.trips,csv.handover,csv.handoverId')
    expect(row).toBe('Bus 1,2026-11-29 07:40,2026-11-29 12:00,endedHow.automatic,N:u1,u1,csv.no,N:u2,u2,csv.yes,08:00 A,,')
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

  it('marks shifts started on a bus screen (office#134)', () => {
    const [, row] = shiftsCsv([{ ...shift, bus_screen: true }], [], ctx).trim().split('\r\n')
    expect(row).toContain(',N:u1,u1,csv.yes,N:u2,u2,')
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
  const { hasTracker } = await import('../../app/utils/tracker')
  it('is a vehicle without sign-in, or one with a tracker ID', () => {
    expect(hasTracker({ sign_in_required: false, traccar_device_id: null })).toBe(true)
    expect(hasTracker({ sign_in_required: true, traccar_device_id: 'bpv-0123' })).toBe(true)
    expect(hasTracker({ sign_in_required: true, traccar_device_id: null })).toBe(false)
    expect(hasTracker({ sign_in_required: true, traccar_device_id: '' })).toBe(false)
  })
})
