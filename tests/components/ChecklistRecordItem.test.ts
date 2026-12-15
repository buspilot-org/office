import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import ChecklistRecordItem from '~/components/ChecklistRecordItem.vue'
import type { RecordRow } from '~/utils/shiftLog'

const record = (over: Partial<RecordRow> = {}): RecordRow => ({
  id: 'r1',
  checklist_id: 'c1',
  checklist_name: { ja: '乗務前点検', en: 'Pre-trip check' },
  template: null,
  template_kind: null,
  cleared_by_record_id: null,
  moment: 'shift_start',
  shift_id: 's1',
  vehicle_name: 'Bus 1',
  user_id: 'u1',
  user_name: 'Tanaka',
  answers: [],
  passed: true,
  blocking_failed: false,
  checked_at: '2026-11-28T22:35:00Z',
  confirmed_by: null,
  confirmed_at: null,
  device_id: null,
  ...over,
})

const props = (r: RecordRow) => ({ record: r, name: (id: string | null) => id ?? '', optionLabel: () => null })

describe('ChecklistRecordItem', () => {
  it('says when the record was answered on a bus screen (office#134)', async () => {
    const w = await mountSuspended(ChecklistRecordItem, { props: props(record({ shift_id: null, device_id: 'bps-0123456789abcdef0123456789abcdef' })) })
    expect(w.find('[data-testid="record-bus-screen"]').text()).toContain('Answered on the bus screen')
  })

  it('shows no mark for a record from a phone or without a device', async () => {
    for (const device_id of ['phone-123', null]) {
      const w = await mountSuspended(ChecklistRecordItem, { props: props(record({ device_id })) })
      expect(w.find('[data-testid="record-bus-screen"]').exists()).toBe(false)
    }
  })
})
