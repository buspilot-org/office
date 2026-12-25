import { describe, expect, it } from 'vitest'
import { limitMessage, limitProblem, PER_DAY, PER_OPERATOR, PER_PARENT, PLAN_LIMITS } from '../../app/utils/limits'
import en from '../../i18n/locales/en.json'
import ja from '../../i18n/locales/ja.json'

// A small stand-in for vue-i18n's t(): looks the key up and fills {params}.
function translator(messages: unknown) {
  return (key: string, params: Record<string, unknown> = {}) => {
    const msg = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], messages)
    if (typeof msg !== 'string') throw new Error(`missing message ${key}`)
    return msg.replace(/\{(\w+)\}/g, (_, p: string) => String(params[p]))
  }
}
const tEn = translator(en)
const tJa = translator(ja)
const message = (err: unknown, t = tEn, locale = 'en') => {
  const p = limitProblem(err)
  return p && limitMessage(p, t, locale)
}

describe('limitProblem', () => {
  it('reads a per-operator total', () => {
    const err = { code: '54000', message: 'limit exceeded: stops per operator (at most 10000)', hint: 'limit:stops_per_operator:10000', details: null }
    expect(limitProblem(err)).toEqual({ kind: 'perOperator', thing: 'stops', max: 10000 })
    expect(message(err)).toBe('You can have at most 10,000 stops. Delete ones you no longer use to add more.')
    expect(message(err, tJa, 'ja')).toBe('停留所は10,000件までです。使っていないものを削除すると、追加できます。')
  })

  it('reads a per-day limit', () => {
    const err = { code: '54000', message: 'limit exceeded: posts per day (at most 500)', hint: 'limit:posts_per_day:500' }
    expect(limitProblem(err)).toEqual({ kind: 'perDay', thing: 'posts', max: 500 })
    expect(message(err)).toBe('You can add at most 500 news posts a day. You can add more tomorrow.')
    expect(message(err, tJa, 'ja')).toBe('今日追加できるお知らせは500件までです。明日また追加できます。')
  })

  it('reads limits per parent row', () => {
    expect(message({ code: '54000', hint: 'limit:stops_per_live_trip:200' })).toBe('A live trip can have at most 200 stops. Remove some, then save.')
    expect(message({ code: '54000', hint: 'limit:items_per_checklist:100' }, tJa, 'ja')).toBe('1つのチェックリストの質問は100件までです。減らしてから保存してください。')
  })

  it('gives the generic message for an unknown key', () => {
    expect(limitProblem({ code: '54000', hint: 'limit:follows_per_device:100' })).toEqual({ kind: 'generic' })
    expect(limitProblem({ code: '54000', hint: 'limit:rockets_per_operator:5' })).toEqual({ kind: 'generic' })
    expect(message({ code: '54000', hint: 'limit:rockets_per_day:5' }, tJa, 'ja')).toBe('上限に達したため、これ以上は追加できません。')
  })

  it('gives the generic message for a malformed or missing hint, never the raw text', () => {
    for (const hint of ['limit:stops_per_operator', 'limit:stops_per_operator:lots', 'limit:stops_per_operator:0', 'stops_per_operator:10', '', undefined]) {
      const err = { code: '54000', message: 'limit exceeded: secret raw text', hint }
      expect(limitProblem(err)).toEqual({ kind: 'generic' })
      expect(message(err)).not.toContain('raw')
    }
  })

  it('reads a length limit from the constraint name', () => {
    const err = { code: '23514', message: 'new row for relation "stop" violates check constraint "stop_name_size"' }
    expect(limitProblem(err)).toEqual({ kind: 'tooLong', max: 500 })
    expect(message(err)).toBe('This text is too long (at most 500 characters). Please shorten it.')
    expect(message({ code: '23514', message: 'violates check constraint "post_body_size"' }, tJa, 'ja')).toBe('入力が長すぎます（10,000文字まで）。短くしてください。')
  })

  it('names checklist choices and unknown size constraints plainly', () => {
    expect(message({ code: '23514', message: 'violates check constraint "checklist_item_options_size"' }))
      .toBe('A question can have at most 50 choices, each at most 200 characters. Remove some, then save.')
    expect(message({ code: '23514', message: 'violates check constraint "something_new_size"' })).toBe('Some text is too long. Please shorten it.')
  })

  it('reads the checklist answer limit', () => {
    expect(limitProblem({ code: '22023', message: 'answer too long (at most 1000 characters)', hint: 'limit:checklist_answer:1000' }))
      .toEqual({ kind: 'tooLong', max: 1000 })
  })

  it('leaves other errors alone', () => {
    expect(limitProblem({ code: '23514', message: 'violates check constraint "trip_time_order"' })).toBeNull()
    // A name like that in the row's values (details) is not the constraint.
    expect(limitProblem({ code: '23514', message: 'violates check constraint "trip_time_order"', details: 'Failing row contains (shoe_size).' })).toBeNull()
    expect(limitProblem({ code: '22023', message: 'invalid' })).toBeNull()
    expect(limitProblem({ code: '42501', message: 'permission denied' })).toBeNull()
    expect(limitProblem(new Error('network'))).toBeNull()
    expect(limitProblem('text')).toBeNull()
    expect(limitProblem(null)).toBeNull()
  })

  it('reads plan limits (server#182)', () => {
    expect(limitProblem({ code: '54000', message: 'plan limit: vehicles that count (at most 3)', hint: 'plan:max_vehicles:3' }))
      .toEqual({ kind: 'plan', key: 'max_vehicles', limit: 3 })
    expect(limitProblem({ code: '54000', message: 'x', hint: 'plan:scheduled_routes:false' }))
      .toEqual({ kind: 'plan', key: 'scheduled_routes', limit: null })
    expect(limitProblem({ code: '54000', message: 'x', hint: 'plan:active_days_per_month:0' }))
      .toEqual({ kind: 'plan', key: 'active_days_per_month', limit: 0 })
    expect(limitProblem({ code: '54000', message: 'x', hint: 'plan:public_api:false' })).toEqual({ kind: 'plan', key: 'public_api', limit: null })
    expect(limitProblem({ code: '54000', message: 'x', hint: 'plan:something_new:false' })).toEqual({ kind: 'generic' })
    expect(limitProblem({ code: '54000', message: 'x', hint: 'plan:max_vehicles:false' })).toEqual({ kind: 'generic' })
  })

  it('reads the start window and started-trip hints (server#185)', () => {
    expect(limitProblem({ code: '54000', message: 'x', hint: 'plan:start_window:1' }))
      .toEqual({ kind: 'plan', key: 'start_window', limit: 1 })
    expect(limitProblem({ code: '54000', message: 'x', hint: 'plan:started_trip:false' }))
      .toEqual({ kind: 'plan', key: 'started_trip', limit: null })
    expect(limitProblem({ code: '54000', message: 'x', hint: 'plan:started_trip:3' })).toEqual({ kind: 'generic' })
    expect(limitProblem({ code: '54000', message: 'x', hint: 'plan:start_window:false' })).toEqual({ kind: 'generic' })
    expect(limitProblem({ code: '54000', message: 'x', hint: 'plan:start_window:2' })).toEqual({ kind: 'generic' })
    const window = limitMessage({ kind: 'plan', key: 'start_window', limit: 1 }, tJa, 'ja')
    expect(window).toContain('今日・昨日・明日')
    expect(window).not.toContain('上限')
    expect(limitMessage({ kind: 'plan', key: 'started_trip', limit: null }, tEn, 'en')).toContain('another day')
  })

  it('says plan limits in plain words', () => {
    const ja = limitMessage({ kind: 'plan', key: 'max_vehicles', limit: 3 }, tJa, 'ja')
    expect(ja).toContain('3 台まで')
    expect(ja).not.toMatch(/plan limit|54000/)
    expect(limitMessage({ kind: 'plan', key: 'scheduled_routes', limit: null }, tEn, 'en')).toContain('timetable')
  })

  it('has a message for every key in both languages', () => {
    for (const t of [tEn, tJa]) {
      for (const key of PLAN_LIMITS) expect(t(`limits.plan.${key}`, { n: 1 })).toBeTruthy()
      for (const thing of [...PER_OPERATOR, ...PER_DAY]) expect(t(`limits.things.${thing}`)).toBeTruthy()
      for (const key of PER_PARENT) expect(t(`limits.perParent.${key}`, { n: 1 })).toBeTruthy()
    }
  })
})
