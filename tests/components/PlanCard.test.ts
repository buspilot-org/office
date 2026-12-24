import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import PlanCard from '~/components/PlanCard.vue'
import type { PlanUsage } from '~/utils/plan'

const usage = (extra: Partial<PlanUsage> = {}, ent: Partial<PlanUsage['entitlements']> = {}): PlanUsage => ({
  plan: 'free',
  limited: true,
  today: '2026-12-05',
  vehicles_counted_today: 1,
  days_used_this_month: 8,
  entitlements: {
    max_vehicles: 1, scheduled_routes: false, active_days_per_month: 8,
    fleet_features: false, gtfs_publishing: false, compliance: false, public_api: false, ...ent,
  },
  ...extra,
})

describe('PlanCard', () => {
  it('says everything is available while limits are off', async () => {
    const w = await mountSuspended(PlanCard, { props: { usage: usage({ limited: false }), planName: 'Demo' } })
    expect(w.find('[data-testid="plan-name"]').text()).toBe('Demo')
    expect(w.find('[data-testid="plan-unlimited"]').exists()).toBe(true)
    expect(w.text()).not.toContain('contact')
    expect(w.find('[data-testid="plan-table"]').exists()).toBe(false)
  })

  it('shows use against the limits and what is included', async () => {
    const w = await mountSuspended(PlanCard, { props: { usage: usage(), planName: 'Free' } })
    expect(w.find('[data-testid="plan-vehicles"]').text()).toContain('1 of 1')
    expect(w.find('[data-testid="plan-days"]').text()).toContain('8 of 8')
    expect(w.find('[data-testid="plan-feature-scheduled_routes"]').text()).toContain('Not included')
    expect(w.find('[data-testid="plan-vehicles-full"]').exists()).toBe(true)
    expect(w.find('[data-testid="plan-days-full"]').exists()).toBe(true)
    expect(w.find('[data-testid="plan-no-timetables"]').exists()).toBe(true)
  })

  it('shows no limit where the plan has none', async () => {
    const w = await mountSuspended(PlanCard, {
      props: { usage: usage({ vehicles_counted_today: 5, days_used_this_month: 12 }, { max_vehicles: null, active_days_per_month: null, scheduled_routes: true }), planName: 'Large' },
    })
    expect(w.find('[data-testid="plan-vehicles"]').text()).toContain('5 (no limit)')
    expect(w.find('[data-testid="plan-feature-scheduled_routes"]').text()).toContain('Included')
    expect(w.find('[data-testid="plan-vehicles-full"]').exists()).toBe(false)
    expect(w.find('[data-testid="plan-days-full"]').exists()).toBe(false)
    expect(w.find('[data-testid="plan-no-timetables"]').exists()).toBe(false)
  })

  it('says how far back the trip history goes', async () => {
    const card = async (ent: Partial<PlanUsage['entitlements']>) => (await mountSuspended(PlanCard, { props: { usage: usage({}, ent), planName: 'Free' } })).find('[data-testid="plan-history"]')
    expect((await card({ history_days: 7 })).text()).toBe('7 days, today included')
    expect((await card({ history_days: null })).text()).toBe('Everything that is kept (no limit)')
    // A server without this limit: no row at all.
    expect((await card({})).exists()).toBe(false)
  })
})
