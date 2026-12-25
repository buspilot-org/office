import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import ChecklistDialog from '~/components/ChecklistDialog.vue'
import type { ChecklistFull } from '~/components/ChecklistDialog.vue'
import ChecklistRecordItem from '~/components/ChecklistRecordItem.vue'
import type { RecordRow } from '~/utils/shiftLog'

// Photos in checklist answers and saving a checklist in one step (server#32).
type Answer = { data: unknown, error: { code: string, message: string } | null }
let answers: Answer[] = []
const rpc = vi.fn(async (_fn: string, _args: Record<string, unknown>): Promise<Answer> => answers.shift() ?? { data: _fn === 'save_checklist' ? { id: 'c1', updated_at: 'v2' } : [], error: null })
const createSignedUrls = vi.fn(async (paths: string[], _seconds: number) => ({ data: paths.map(path => ({ path, signedUrl: `https://project.supabase.co/sign/${path}`, error: null })), error: null }))
const createSignedUrl = vi.fn(async (path: string, _seconds: number) => ({ data: { signedUrl: `https://project.supabase.co/large/${path}` }, error: null }))
const from = vi.fn((_bucket: string) => ({ createSignedUrls, createSignedUrl }))
mockNuxtImport('useSupabaseClient', () => () => ({ rpc, storage: { from } }))
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))

if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}
const byTestId = (id: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)]

beforeEach(() => {
  answers = []
  vi.clearAllMocks()
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: 'op1', slug: 'demo', name: { en: 'Demo' }, timezone: 'Asia/Tokyo', languages: ['en'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00' } }]
  useState<{ text: string }[]>('notices').value = []
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('photos in the shift log', () => {
  const record = (photos: string[] | null): RecordRow => ({
    id: 'r1', checklist_id: 'c1', checklist_name: { en: 'Check' }, template: null, template_kind: null, cleared_by_record_id: null, moment: 'shift_start',
    shift_id: 's1', vehicle_name: 'Bus 1', user_id: 'u1', user_name: 'Tanaka', passed: true, blocking_failed: false, checked_at: '2026-11-28T22:35:00Z',
    confirmed_by: null, confirmed_at: null, device_id: null,
    answers: [{ item_id: 'i1', key: null, label: { en: 'Marks' }, kind: 'photo', value: photos, ok: true }],
  })
  async function opened(photos: string[] | null) {
    const w = await mountSuspended(ChecklistRecordItem, { props: { record: record(photos), name: () => 'x', optionLabel: () => null } })
    expect(rpc).not.toHaveBeenCalled()
    await w.find('[data-testid="toggle-answers"]').trigger('click')
    await flushPromises()
    return w
  }

  it('shows each photo through a one-minute link, and says what is not here', async () => {
    answers = [{ data: [
      { photo_id: 'a', item_id: 'i1', path: 'op1/a.jpg', state: 'here' },
      { photo_id: 'b', item_id: 'i1', path: 'op1/b.jpg', state: 'waiting' },
    ], error: null }]
    const w = await opened(['a', 'b', 'gone'])
    expect(rpc).toHaveBeenCalledWith('checklist_photos', { p_record_id: 'r1' })
    expect(from).toHaveBeenCalledWith('checklist-photos')
    expect(createSignedUrls).toHaveBeenCalledWith(['op1/a.jpg'], 60)
    const pictures = w.findAll('[data-testid="answer-photo"] img')
    expect(pictures.map(p => [p.attributes('src'), p.attributes('alt')])).toEqual([['https://project.supabase.co/sign/op1/a.jpg', 'Photo 1: Marks']])
    expect(w.findAll('[data-testid="answer-photo-note"]').map(n => n.attributes('data-state'))).toEqual(['waiting', 'deleted'])

    // Large: a new link, as the first may have ended.
    await w.find('[data-testid="answer-photo"]').trigger('click')
    await flushPromises()
    expect(byTestId('photo-dialog')[0]!.querySelector('img')!.src).toBe('https://project.supabase.co/large/op1/a.jpg')
  })

  it('no photo taken: says so and asks for nothing', async () => {
    const w = await opened([])
    expect(w.find('[data-testid="answers"]').text()).toContain('No photo')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('support staff: the photos are for the operator only', async () => {
    answers = [{ data: null, error: { code: '42501', message: 'not allowed' } }]
    const w = await opened(['a'])
    expect(w.find('[data-testid="answer-photos"]').text()).toContain('Only the owners and editors')
  })

  it('could not be read: again on request', async () => {
    answers = [{ data: null, error: { code: '', message: 'offline' } }, { data: [{ photo_id: 'a', item_id: 'i1', path: 'op1/a.jpg', state: 'here' }], error: null }]
    const w = await opened(['a'])
    await w.find('[data-testid="answer-photos"] button').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-testid="answer-photo"]')).toHaveLength(1)
  })

  const here = (id: string) => ({ photo_id: id, item_id: 'i1', path: `op1/${id}.jpg`, state: 'here' })

  it('a photo that is there but has no link or does not load: never "did not arrive"', async () => {
    answers = [{ data: [here('a'), here('b')], error: null }, { data: [here('a'), here('b')], error: null }]
    createSignedUrls.mockImplementationOnce(async paths => ({ data: paths.map((path, i) => ({ path, signedUrl: i === 0 ? '' : `https://project.supabase.co/sign/${path}`, error: null })), error: null }))
    const w = await opened(['a', 'b'])
    expect(w.findAll('[data-testid="answer-photo"]')).toHaveLength(1)
    expect(w.findAll('[data-testid="answer-photo-note"]')).toHaveLength(0)
    await w.find('[data-testid="answer-photo"] img').trigger('error')
    expect(w.findAll('[data-testid="answer-photo"]')).toHaveLength(0)
    await w.find('[data-testid="photos-again"]').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-testid="answer-photo"]')).toHaveLength(2)
    expect(w.find('[data-testid="photos-again"]').exists()).toBe(false)
  })

  it('a late link does not replace the photo opened after it', async () => {
    answers = [{ data: [here('a'), here('b')], error: null }]
    const w = await opened(['a', 'b'])
    let late = () => {}
    createSignedUrl.mockImplementationOnce(path => new Promise((resolve) => {
      late = () => resolve({ data: { signedUrl: `https://project.supabase.co/large/${path}` }, error: null })
    }))
    const [a, b] = w.findAll('[data-testid="answer-photo"]')
    await a!.trigger('click')
    await b!.trigger('click')
    await flushPromises()
    late()
    await flushPromises()
    expect(byTestId('photo-dialog')[0]!.querySelector('img')!.src).toContain('/large/op1/b.jpg')
  })
})

describe('saving a checklist', () => {
  const saved: ChecklistFull = {
    id: 'c1', name: { en: 'Check' }, moment: 'shift_start', template: null, template_kind: null, active: true, sort_order: 0, updated_at: '2026-12-01T00:00:00.123456+00:00',
    checklist_item: [
      { id: 'i2', key: null, label: { en: 'Photo' }, help: null, kind: 'photo', required: true, expected: null, options: null, blocks_start: false, position: 20 },
      { id: 'i1', key: null, label: { en: 'Tyres' }, help: null, kind: 'yes_no', required: true, expected: true, options: null, blocks_start: true, position: 10 },
    ],
    checklist_vehicle: [{ vehicle_id: 'v1' }],
  }
  async function save(checklist: ChecklistFull | null) {
    const w = await mountSuspended(ChecklistDialog, { props: { modelValue: true, checklist, vehicles: [{ id: 'v1', name: 'Bus 1' }] } })
    await flushPromises()
    byTestId('save-checklist')[0]!.click()
    await flushPromises()
    return w
  }

  it('sends everything at once, in order, with the version it was opened at', async () => {
    const w = await save(saved)
    expect(byTestId('photo-hint')).toHaveLength(1)
    expect(rpc).toHaveBeenCalledExactlyOnceWith('save_checklist', {
      p_operator_id: 'op1', p_id: 'c1', p_updated_at: '2026-12-01T00:00:00.123456+00:00', p_name: { en: 'Check' }, p_moment: 'shift_start', p_active: true,
      p_items: [
        { id: 'i1', key: null, label: { en: 'Tyres' }, help: null, kind: 'yes_no', required: true, expected: true, options: null, blocks_start: true },
        { id: 'i2', key: null, label: { en: 'Photo' }, help: null, kind: 'photo', required: true, expected: null, options: null, blocks_start: false },
      ],
      p_vehicle_ids: ['v1'],
    })
    expect(w.emitted('update:modelValue')).toEqual([[false]])
    expect(w.emitted('saved')).toHaveLength(1)
  })

  it('changed by someone else meanwhile: says so, stays open and loads the page again', async () => {
    answers = [{ data: null, error: { code: 'BP409', message: 'changed' } }]
    const w = await save(saved)
    expect(useState<{ text: string }[]>('notices').value.map(n => n.text)).toEqual([expect.stringContaining('Someone else changed or deleted this checklist')])
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(w.emitted('saved')).toHaveLength(1)
  })

  it('a retry after a lost answer is the same save', async () => {
    answers = [{ data: null, error: { code: '', message: 'offline' } }]
    const w = await save({ ...saved, id: 'c1' })
    // The page loads again: the save may have arrived.
    expect(w.emitted('saved')).toHaveLength(1)
    byTestId('save-checklist')[0]!.click()
    await flushPromises()
    expect(rpc.mock.calls[1]).toEqual(rpc.mock.calls[0])
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  async function editName(value: string) {
    const input = byTestId('checklist-dialog')[0]!.querySelector<HTMLInputElement>('input[type="text"]')!
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    byTestId('save-checklist')[0]!.click()
    await flushPromises()
  }
  const sent = () => rpc.mock.calls.map(([, a]) => [a.p_id, a.p_updated_at, (a.p_name as { en: string }).en])

  it('changed again after a lost answer: settles the first save, then builds on it', async () => {
    answers = [{ data: null, error: { code: '', message: 'offline' } }, { data: { id: 'c1', updated_at: 'v2' }, error: null }]
    const w = await save(saved)
    answers.push({ data: { id: 'c1', updated_at: 'v3' }, error: null })
    await editName('Better')
    expect(sent()).toEqual([['c1', saved.updated_at, 'Check'], ['c1', saved.updated_at, 'Check'], ['c1', 'v2', 'Better']])
    expect(w.emitted('update:modelValue')).toEqual([[false]])
  })

  it('changed again after a lost answer, but someone else was first: a conflict', async () => {
    answers = [{ data: null, error: { code: '', message: 'offline' } }, { data: null, error: { code: 'BP409', message: 'changed' } }]
    const w = await save(saved)
    await editName('Better')
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('the alcohol check: regulated questions keep what the server set, also at shift end', async () => {
    await save({ ...saved, template: 'alcohol_check', template_kind: 'full', moment: 'shift_end', checklist_item: [
      { id: 'i1', key: 'result', label: { en: 'Alcohol' }, help: null, kind: 'yes_no', required: true, expected: false, options: null, blocks_start: true, position: 10 },
      { id: 'i2', key: null, label: { en: 'Own' }, help: null, kind: 'yes_no', required: true, expected: true, options: null, blocks_start: true, position: 20 },
    ] })
    const items = rpc.mock.calls[0]![1].p_items as { key: string | null, expected: unknown, blocks_start: boolean }[]
    expect(items.map(i => [i.key, i.expected, i.blocks_start])).toEqual([['result', false, true], [null, true, false]])
  })
})
