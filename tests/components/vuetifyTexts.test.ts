// Vuetify's own texts come from vue-i18n (office#190): without them a list
// shows the key, for example "$vuetify.noDataText".
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { en, ja } from 'vuetify/locale'
import { useLocale } from 'vuetify'
import { VAutocomplete } from 'vuetify/components'
import LiveTripDialog from '~/components/LiveTripDialog.vue'
import { fakeSupabase } from './fakeSupabase'

const fake = fakeSupabase()
mockNuxtImport('useSupabaseClient', () => () => fake.client)
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))

// Vuetify overlays read window.visualViewport, which happy-dom lacks.
if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

afterEach(async () => {
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

const keys = (o: object, path = '$vuetify'): string[] =>
  Object.entries(o).flatMap(([k, v]) => typeof v === 'string' ? [`${path}.${k}`] : keys(v as object, `${path}.${k}`))

describe('Vuetify texts', () => {
  it.each([['ja', ja], ['en', en]] as const)('has every text in %s', async (code, texts) => {
    await useNuxtApp().$i18n.setLocale(code)
    const locale: { t?: ReturnType<typeof useLocale>['t'] } = {}
    await mountSuspended(defineComponent({ setup() {
      locale.t = useLocale().t
      return () => null
    } }))
    const all = keys(texts)
    expect(all).toContain('$vuetify.noDataText')
    expect(all.filter(key => locale.t!(key, 1, 2, 3).includes('$vuetify'))).toEqual([])
    expect(locale.t!('$vuetify.noDataText')).toBe(code === 'ja' ? '該当する項目がありません' : 'Nothing found')
    expect(locale.t!('$vuetify.input.clear', 'X')).toBe(code === 'ja' ? 'Xを消去' : 'Clear X')
  })

  it.each(['stops', 'ends'])('says that there are no stops yet (%s)', async (kind) => {
    useState<string | null>('operator-current').value = 'op1'
    useState('operator-memberships').value = [{ role: 'owner', operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00' } }]
    const props = { modelValue: true, trip: null, vehicles: [], routes: [], patterns: [], stops: [], audiences: [], ownVehicleIds: null }
    const wrapper = await mountSuspended(LiveTripDialog, { props })
    await flushPromises()
    document.querySelector<HTMLInputElement>(`input[type="radio"][value="${kind}"]`)!.click()
    await flushPromises()
    const lists = () => wrapper.findAllComponents(VAutocomplete)
    expect(lists().length).toBe(2)
    expect(lists().map(l => l.props('noDataText'))).toEqual(['No stops yet', 'No stops yet'])
    await wrapper.setProps({ stops: [{ id: 's1', name: { ja: '北野坂' } }] })
    expect(lists().map(l => l.props('noDataText'))).toEqual(['$vuetify.noDataText', '$vuetify.noDataText'])
  })
})
