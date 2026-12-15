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
  ...over,
})

const props = (r: RecordRow) => ({ record: r, name: (id: string | null) => id ?? '', optionLabel: () => null })

describe('ChecklistRecordItem', () => {
  it('says when the record belongs to a shift started on a bus screen (office#134)', async () => {
    const w = await mountSuspended(ChecklistRecordItem, { props: props(record({ shift: { bus_screen: true } })) })
    expect(w.find('[data-testid="record-bus-screen"]').text()).toContain('Bus screen shift')
  })

  it('shows no mark for other shifts or without a shift', async () => {
    for (const shift of [{ bus_screen: false }, null, undefined]) {
      const w = await mountSuspended(ChecklistRecordItem, { props: props(record({ shift })) })
      expect(w.find('[data-testid="record-bus-screen"]').exists()).toBe(false)
    }
  })
})
