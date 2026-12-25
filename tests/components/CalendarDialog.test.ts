// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CalendarDialog from '../../app/components/CalendarDialog.vue'

const sent: unknown[][] = []
mockNuxtImport('useSupabaseClient', () => () => ({
  from: (table: string) => ({
    insert: (values: unknown) => {
      sent.push([table, 'insert', values])
      return Promise.resolve({ error: null })
    },
    update: (values: unknown) => ({
      eq: (_: string, id: string) => {
        sent.push([table, 'update', id, values])
        return Promise.resolve({ error: null })
      },
    }),
  }),
}))
mockNuxtImport('useOperator', () => () => ({ currentId: { value: 'op1' }, languages: { value: ['ja', 'en'] } }))
mockNuxtImport('useNotify', () => () => ({ success: () => {}, error: () => {} }))
vi.stubGlobal('visualViewport', new EventTarget())

const holidays = [
  { date: '2026-11-23', name: { ja: '勤労感謝の日', en: 'Labour Thanksgiving Day' } }, // Monday
  { date: '2027-03-21', name: { ja: '春分の日', en: 'Vernal Equinox Day' } }, // Sunday
]
const saved = {
  id: 'c1', operator_id: 'op1', name: '土日祝', weekdays: 96, start_date: '2026-11-01', end_date: '2027-03-31',
  skip_national_holidays: false, run_on_national_holidays: true, calendar_exception: [],
}

async function open(calendar: object | null) {
  await mountSuspended(CalendarDialog, { props: { modelValue: true, calendar, holidays } as never })
  await flushPromises()
}
const radios = () => [...document.body.querySelectorAll<HTMLInputElement>('[data-testid="calendar-holiday-mode"] input')]
const listed = () => document.body.querySelector('[data-testid="dialog-holidays"]')?.textContent ?? ''
async function save() {
  [...document.body.querySelectorAll<HTMLButtonElement>('.v-card-actions button')].at(-1)!.click()
  await flushPromises()
}
async function choose(i: number) {
  radios()[i]!.click()
  await flushPromises()
}

afterEach(() => {
  document.body.innerHTML = ''
  sent.length = 0
})

describe('CalendarDialog: national holidays (server#484)', () => {
  it('a new calendar has no service on them', async () => {
    await open(null)
    expect(radios().map(r => r.checked)).toEqual([true, false, false])
  })

  it('a 土日祝 calendar lists the holidays on every weekday and stays as it is when saved', async () => {
    await open(saved)
    expect(radios().map(r => r.checked)).toEqual([false, false, true])
    expect(listed()).toContain('2026-11-23')
    expect(listed()).toContain('2027-03-21')
    await save()
    expect(sent).toEqual([['service_calendar', 'update', 'c1', expect.objectContaining({ weekdays: 96, skip_national_holidays: false, run_on_national_holidays: true })]])
  })

  it('always sends both columns, so changing the choice is never refused', async () => {
    await open(saved)
    await choose(0)
    expect(listed()).not.toContain('2026-11-23')
    expect(listed()).toContain('2027-03-21')
    await save()
    expect(sent[0]?.[3]).toMatchObject({ skip_national_holidays: true, run_on_national_holidays: false })
  })

  it('service only if the weekday has it', async () => {
    await open(saved)
    await choose(1)
    expect(listed()).not.toContain('2026-11-23')
    expect(listed()).toContain('2027-03-21')
    await save()
    expect(sent[0]?.[3]).toMatchObject({ skip_national_holidays: false, run_on_national_holidays: false })
  })
})
