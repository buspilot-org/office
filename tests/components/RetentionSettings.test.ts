// How long records are kept, on the settings page (office#150).
import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import RetentionSettings from '~/components/RetentionSettings.vue'

const OP = 'd0000000-0000-4000-8000-000000000001'
const operator = { id: OP, slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-12-21T00:00:00+00:00' }

let row: Record<string, unknown> | null = null
const updates: Array<{ values: unknown, filters: Array<[string, unknown]> }> = []
// 'ok': the update applies; 'conflict': changed elsewhere (no row).
let updateResult: 'ok' | 'conflict' = 'ok'
function builder() {
  const filters: Array<[string, unknown]> = []
  let values: unknown = null
  const b: Record<string, unknown> = {}
  b.select = () => b
  b.eq = (col: string, v: unknown) => {
    filters.push([col, v])
    return b
  }
  b.update = (v: unknown) => {
    values = v
    return b
  }
  b.maybeSingle = () => {
    if (values === null) return Promise.resolve({ data: row, error: null })
    updates.push({ values, filters })
    if (updateResult === 'conflict') return Promise.resolve({ data: null, error: null })
    return Promise.resolve({ data: { ...operator, updated_at: '2026-12-21T01:00:00+00:00', ...(values as object) }, error: null })
  }
  return b
}
mockNuxtImport('useSupabaseClient', () => () => ({ from: () => builder() }))

function signIn() {
  useState<string | null>('operator-current').value = OP
  useState('operator-memberships').value = [{ role: 'owner', canBook: true, operator }]
}

beforeEach(async () => {
  await useNuxtApp().$i18n.setLocale('ja')
  row = { shift_log_retention_days: 365, trip_track_retention_days: 180 }
  updates.length = 0
  updateResult = 'ok'
  signIn()
})

const save = (w: Awaited<ReturnType<typeof mountSuspended>>) => w.find('[data-testid="retention-save"]')

describe('RetentionSettings', () => {
  it('shows both periods in plain words; nothing to save until a value changes', async () => {
    const w = await mountSuspended(RetentionSettings)
    await flushPromises()
    expect((w.find('input[name="shift-log-days"]').element as HTMLInputElement).value).toBe('365')
    expect((w.find('input[name="trip-track-days"]').element as HTMLInputElement).value).toBe('180')
    expect(w.text()).toContain('乗務の記録')
    expect(w.text()).toContain('走行の記録')
    expect(w.text()).toContain('アルコールチェックの記録は、この設定にかかわらず1年間残ります')
    expect(w.text()).toContain('チェックリストの記録')
    expect(save(w).attributes('disabled')).toBeDefined()
  })

  it('saves both values, and keeps the operator\'s updated_at current for the form above', async () => {
    const w = await mountSuspended(RetentionSettings)
    await flushPromises()
    await w.find('input[name="trip-track-days"]').setValue('90')
    await flushPromises()
    expect(save(w).attributes('disabled')).toBeUndefined()
    await save(w).trigger('click')
    await flushPromises()
    expect(updates).toEqual([{
      values: { shift_log_retention_days: 365, trip_track_retention_days: 90 },
      // Only this operator, and only if nobody saved it since it was loaded.
      filters: [['id', OP], ['updated_at', operator.updated_at]],
    }])
    const m = useState<Array<{ operator: { updated_at: string } }>>('operator-memberships').value
    expect(m[0]!.operator.updated_at).toBe('2026-12-21T01:00:00+00:00')
    expect(m[0]!.operator).not.toHaveProperty('trip_track_retention_days')
    expect(save(w).attributes('disabled')).toBeDefined()
  })

  it('out of range: says so and cannot save', async () => {
    const w = await mountSuspended(RetentionSettings)
    await flushPromises()
    await w.find('input[name="shift-log-days"]').setValue('10')
    await flushPromises()
    expect(w.text()).toContain('30から1830までの整数で入力してください')
    expect(save(w).attributes('disabled')).toBeDefined()
  })

  it('a failed read says so instead of loading forever', async () => {
    row = null
    const w = await mountSuspended(RetentionSettings)
    await flushPromises()
    expect(w.find('input[name="shift-log-days"]').exists()).toBe(false)
    expect(w.find('[data-testid="retention-failed"]').text()).toContain('保存期間を読み込めませんでした')
    expect(save(w).attributes('disabled')).toBeDefined()
  })

  it('changed elsewhere since the page loaded: nothing overwritten, the page reloads', async () => {
    updateResult = 'conflict'
    const w = await mountSuspended(RetentionSettings)
    await flushPromises()
    await w.find('input[name="trip-track-days"]').setValue('90')
    await flushPromises()
    await save(w).trigger('click')
    await flushPromises()
    expect(w.emitted('reloaded')).toHaveLength(1)
    // The cached operator is untouched, and the fields show the stored values again.
    const m = useState<Array<{ operator: { updated_at: string } }>>('operator-memberships').value
    expect(m[0]!.operator.updated_at).toBe(operator.updated_at)
    expect((w.find('input[name="trip-track-days"]').element as HTMLInputElement).value).toBe('180')
  })
})
