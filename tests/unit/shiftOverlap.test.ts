import { describe, expect, it } from 'vitest'
import { tripsInSeveralShifts } from '../../app/utils/shiftLog'
import { hidesPosition, overlapsOf, overlapTimes, sharedBuses } from '../../app/utils/shiftOverlap'

const note = { id: 'n1', vehicle_name: 'Bus 1', overlap_from: '2026-12-23T23:10:00Z', overlap_to: null, shift_id: 'a', driver_user_id: 'u1', other_shift_id: 'b', other_driver_user_id: 'u2' }
const shift = (id: string, over = {}) => ({ id, vehicle_id: 'v1', ended_at: null, tracking_device_id: `phone-${id}`, ...over })

describe('overlapping shifts (office#189)', () => {
  it('says from when to when, in the operator\'s time zone', () => {
    expect(overlapTimes({ ...note, overlap_to: '2026-12-24T00:30:00Z' }, 'Asia/Tokyo')).toEqual({ from: '2026-12-24 08:10', to: '09:30' })
    expect(overlapTimes({ ...note, overlap_to: '2026-12-24T15:05:00Z' }, 'Asia/Tokyo')).toEqual({ from: '2026-12-24 08:10', to: '2026-12-25 00:05' })
    expect(overlapTimes(note, 'Asia/Tokyo').to).toBeNull()
  })

  it('riders miss the position only while both phones send for the same bus', () => {
    expect(hidesPosition(note, [shift('a'), shift('b')])).toBe(true)
    expect(hidesPosition({ ...note, overlap_to: note.overlap_from }, [shift('a'), shift('b')])).toBe(false)
    // One changed to another bus, ended, sends no position, or is not known here.
    expect(hidesPosition(note, [shift('a'), shift('b', { vehicle_id: 'v2' })])).toBe(false)
    expect(hidesPosition(note, [shift('a'), shift('b', { ended_at: '2026-12-24T00:00:00Z' })])).toBe(false)
    expect(hidesPosition(note, [shift('a'), shift('b', { tracking_device_id: null })])).toBe(false)
    expect(hidesPosition(note, [shift('a')])).toBe(false)
  })

  it('a bus is shared only when two phones send for it', () => {
    expect([...sharedBuses([shift('a'), shift('b'), shift('c', { vehicle_id: 'v2' })])]).toEqual(['v1'])
    expect(sharedBuses([shift('a'), shift('b', { tracking_device_id: null })]).size).toBe(0)
    expect(sharedBuses([shift('a', { vehicle_id: null }), shift('b', { vehicle_id: null })]).size).toBe(0)
  })

  it('names the other driver on each shift', () => {
    expect(overlapsOf('a', [note]).map(o => o.otherUserId)).toEqual(['u2'])
    expect(overlapsOf('b', [note]).map(o => o.otherUserId)).toEqual(['u1'])
    expect(overlapsOf('c', [note])).toEqual([])
  })

  it('finds the trips listed with more than one shift', () => {
    expect([...tripsInSeveralShifts([['t1', 't2'], ['t2', 't3'], []])]).toEqual(['t2'])
  })
})
