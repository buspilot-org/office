// Publishing the timetable as GTFS-JP (office#32).
import { describe, expect, it } from 'vitest'
import { blocksPublishing, contactEmail, corporateNumber, fareYen, hasName, isReading, phoneNumber, routeGaps, sameName, stopGaps, websiteUrl, withJapanese, withReading } from '../../app/utils/gtfs'

describe('GTFS settings fields', () => {
  it('website: full address, with Japanese encoded as the server stores it', () => {
    expect(websiteUrl(' https://example.org ')).toBe('https://example.org/')
    expect(websiteUrl('example.org/bus')).toBe('https://example.org/bus')
    expect(websiteUrl('https://example.org/バス')).toBe('https://example.org/%E3%83%90%E3%82%B9')
    expect(websiteUrl('http://example.org:8080/a?b=c#d')).toBe('http://example.org:8080/a?b=c#d')
    expect(websiteUrl('ｈｔｔｐｓ：／／example.org／バス')).toBe('https://example.org/%E3%83%90%E3%82%B9')
    expect(websiteUrl('')).toBe('')
    for (const bad of ['ftp://example.org', 'https://localhost', 'https://user:pw@example.org', 'javascript:alert(1)', 'みほん町', '2026', '192.0.2.1', 'https://-.example.org', `https://example.org/${'a'.repeat(500)}`]) expect(websiteUrl(bad), bad).toBeNull()
  })

  it('phone: area code and hyphens, also typed in full width', () => {
    expect(phoneNumber('０７８ー１２３ー４５６７')).toBe('078-123-4567')
    expect(phoneNumber('0120-123-456')).toBe('0120-123-456')
    expect(phoneNumber(' ')).toBe('')
    for (const bad of ['0781234567', '1-2', '+81-78-123-4567']) expect(phoneNumber(bad), bad).toBeNull()
  })

  it('email in ASCII', () => {
    expect(contactEmail(' bus@example.org ')).toBe('bus@example.org')
    expect(contactEmail('ｂｕｓ＠example.org')).toBe('bus@example.org')
    expect(contactEmail('')).toBe('')
    for (const bad of ['bus', 'bus@example', '日本@例え.jp', 'a..b@example.org', 'a@-.org', 'a b@example.org']) expect(contactEmail(bad), bad).toBeNull()
  })

  it('corporate number: 13 digits with a matching check digit', () => {
    expect(corporateNumber('7000012050002')).toBe('7000012050002')
    expect(corporateNumber('７-0000-1205-0002')).toBe('7000012050002')
    expect(corporateNumber('')).toBe('')
    for (const bad of ['6000012050002', '700001205000', 'abc']) expect(corporateNumber(bad), bad).toBeNull()
  })

  it('fare: whole yen from 1', () => {
    expect(fareYen('２００')).toBe(200)
    expect(fareYen('100000')).toBe(100000)
    expect(fareYen('1,200')).toBe(1200)
    expect(fareYen('１，２００')).toBe(1200)
    for (const bad of ['', '0', '-5', '1.5', '100001', '1,2', '12,00']) expect(fareYen(bad), bad).toBeNull()
  })
})

describe('names and readings', () => {
  it('asks for the reading right after Japanese', () => {
    expect(withReading(['en', 'ja', 'zh'])).toEqual(['en', 'ja', 'ja-Hrkt', 'zh'])
    expect(withReading(['en'])).toEqual(['en', 'ja', 'ja-Hrkt'])
    expect(withJapanese(['en'])).toEqual(['en', 'ja'])
    expect(withJapanese(['ja', 'en'])).toEqual(['ja', 'en'])
  })
  it('a reading is no name, and has no kanji', () => {
    expect(hasName({ 'ja': ' ', 'ja-Hrkt': 'えきまえ' })).toBe(false)
    expect(hasName({ ja: '駅前' })).toBe(true)
    expect(isReading('えきまえ・エキ 2')).toBe(true)
    expect(isReading('佐々木')).toBe(false)
    expect(isReading('')).toBe(true)
  })
})

it('compares names by their texts, not their order', () => {
  expect(sameName({ ja: 'a', en: 'b' }, { en: 'b', ja: 'a' })).toBe(true)
  expect(sameName({ ja: 'a' }, { 'ja': 'a', 'ja-Hrkt': 'あ' })).toBe(false)
  expect(sameName({ ja: 'a' }, { ja: 'b' })).toBe(false)
})

describe('what is missing', () => {
  it('stops', () => {
    expect(stopGaps({ 'ja': '駅前', 'ja-Hrkt': 'えきまえ', 'en': 'Station' })).toEqual([])
    expect(stopGaps({ ja: '駅前' })).toEqual(['reading', 'english'])
    expect(stopGaps({ ja: 'JR ', en: 'JR' })).toEqual([])
    expect(stopGaps({ en: 'Station' })).toEqual(['japanese'])
    expect(stopGaps(null)).toEqual(['japanese', 'english'])
  })
  it('routes', () => {
    expect(routeGaps({ name: { ja: '循環', en: 'Loop' }, fare_kind: 'varies' })).toEqual([])
    expect(routeGaps({ name: { ja: '循環' }, fare_kind: null })).toEqual(['fare', 'english'])
  })
  it('an English name never holds publishing back', () => {
    expect(blocksPublishing(['english'])).toBe(false)
    expect(blocksPublishing(['english', 'reading'])).toBe(true)
    expect(blocksPublishing([])).toBe(false)
  })
})
