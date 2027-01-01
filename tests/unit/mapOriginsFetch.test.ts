import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_MAP_STYLE_URL } from '../../app/utils/mapStyle'
import {
  DEFAULT_STYLE_ORIGINS,
  DEFAULT_STYLE_TEMPLATE,
  getJson,
  mapOriginsOrFallback,
  retryableStatus,
} from '../../scripts/map-origins.mjs'

// No network: every test passes its own fetch and (mostly) a wait that
// returns at once.
type Answer = Error | { ok: boolean, status: number, headers?: Headers, json: () => Promise<unknown> }
const ok = (body: unknown): Answer => ({ ok: true, status: 200, json: async () => body })
const status = (code: number): Answer => ({ ok: false, status: code, json: async () => ({}) })
const notJson = (): Answer => ({ ok: true, status: 200, json: async () => JSON.parse('<!doctype html>') })
const timeout = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })

/** A fetch that answers each URL from its queue; the last answer repeats. */
function fakeFetch(answers: Record<string, Answer[]>) {
  const calls: string[] = []
  const fetch = vi.fn(async (url: string, _init?: { signal?: AbortSignal }) => {
    calls.push(url)
    const queue = answers[url]
    if (!queue?.length) throw new Error(`unexpected request ${url}`)
    const next = queue.length > 1 ? queue.shift()! : queue[0]!
    if (next instanceof Error) throw next
    return next
  })
  return { fetch, calls }
}

const quiet = { wait: async () => {}, log: () => {} }

describe('retryableStatus', () => {
  it('retries 408, 429 and 5xx, not other 4xx', () => {
    for (const code of [408, 429, 500, 502, 503]) expect(retryableStatus(code)).toBe(true)
    for (const code of [400, 403, 404, 410]) expect(retryableStatus(code)).toBe(false)
  })
})

describe('getJson', () => {
  const url = 'https://example.org/style.json'

  it('tries again after a timeout and a 503, with growing waits', async () => {
    const { fetch, calls } = fakeFetch({ [url]: [timeout(), status(503), ok({ version: 8 })] })
    const waits: number[] = []
    const json = await getJson(url, { fetch, log: () => {}, wait: async (ms: number) => { waits.push(ms) }, backoffMs: 100 })
    expect(json).toEqual({ version: 8 })
    expect(calls).toHaveLength(3)
    expect(waits).toEqual([100, 200])
  })

  it('gives up after the last try with a retryable error that names the URL', async () => {
    const { fetch, calls } = fakeFetch({ [url]: [timeout()] })
    const error = await getJson(url, { fetch, ...quiet, tries: 3 }).catch(e => e)
    expect(error.message).toBe(`${url}: The operation was aborted due to timeout`)
    expect(error.retryable).toBe(true)
    expect(calls).toHaveLength(3)
  })

  it('fails at once on a 404', async () => {
    const { fetch, calls } = fakeFetch({ [url]: [status(404)] })
    const error = await getJson(url, { fetch, ...quiet }).catch(e => e)
    expect(error.message).toBe(`${url}: HTTP 404`)
    expect(error.retryable).toBe(false)
    expect(calls).toHaveLength(1)
  })

  it('fails at once on a 403, marked as refused', async () => {
    const { fetch, calls } = fakeFetch({ [url]: [status(403)] })
    const error = await getJson(url, { fetch, ...quiet }).catch(e => e)
    expect(error.message).toBe(`${url}: HTTP 403`)
    expect(error).toMatchObject({ retryable: false, refused: true })
    expect(calls).toHaveLength(1)
  })

  it('says when the protection in front of the host refused', async () => {
    const challenge = { ok: false, status: 403, headers: new Headers({ 'cf-mitigated': 'challenge' }), json: async () => ({}) }
    const { fetch } = fakeFetch({ [url]: [challenge] })
    const error = await getJson(url, { fetch, ...quiet }).catch(e => e)
    expect(error.message).toBe(`${url}: HTTP 403 (Cloudflare in front of the host: challenge)`)
  })

  it('fails at once on a page that is not JSON', async () => {
    const { fetch, calls } = fakeFetch({ [url]: [notJson()] })
    const error = await getJson(url, { fetch, ...quiet }).catch(e => e)
    expect(error.retryable).toBe(false)
    expect(calls).toHaveLength(1)
  })

  it('times out a body that never arrives, with a new signal for each try', async () => {
    // Headers come at once, the body never: the per-try timeout must cover it.
    const signals: AbortSignal[] = []
    const fetch = vi.fn(async (_url: string, init?: { signal?: AbortSignal }) => {
      const signal = init!.signal!
      signals.push(signal)
      return {
        ok: true,
        status: 200,
        json: () => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
      }
    })
    const error = await getJson(url, { fetch, ...quiet, tries: 2, timeoutMs: 20 }).catch(e => e)
    expect(error.retryable).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(signals[0]).not.toBe(signals[1])
    expect(signals.every(s => s.aborted)).toBe(true)
  })
})

describe('mapOriginsOrFallback', () => {
  const styleUrls = ['ja', 'en'].flatMap(lang => ['', '-dark'].map(dark => `https://buspilot.org/maps/styles/buspilot-${lang}${dark}.json`))
  const tileJsonUrl = 'https://tiles.example.net/tiles.json'
  const style = {
    version: 8,
    glyphs: 'https://buspilot.org/maps/fonts/{fontstack}/{range}.pbf',
    sprite: 'https://buspilot.org/maps/sprites/buspilot',
    sources: { osm: { type: 'vector', url: tileJsonUrl } },
  }
  const tileJson = { tiles: ['https://cdn.example.net/{z}/{x}/{y}.pbf'] }
  const allStyles = (answer: () => Answer) => Object.fromEntries(styleUrls.map(u => [u, [answer()]]))

  it('keeps the default template in step with the app', () => {
    expect(DEFAULT_STYLE_TEMPLATE).toBe(DEFAULT_MAP_STYLE_URL)
  })

  it('adds the known hosts to those read from the style, after retries', async () => {
    const answers = allStyles(() => ok(style))
    answers[styleUrls[0]!] = [timeout(), ok(style)]
    answers[tileJsonUrl] = [status(502), ok(tileJson)]
    const { fetch } = fakeFetch(answers)
    const result = await mapOriginsOrFallback(DEFAULT_STYLE_TEMPLATE, { fetch, ...quiet })
    expect(result).toEqual({
      origins: ['https://buspilot.org', 'https://cdn.example.net', 'https://maps.karida.jp', 'https://tile.openstreetmap.jp', 'https://tiles.example.net'],
      fallback: null,
    })
  })

  it('falls back to the known hosts with a warning when the default style keeps timing out', async () => {
    const { fetch } = fakeFetch(allStyles(timeout))
    const log = vi.fn()
    const result = await mapOriginsOrFallback(DEFAULT_STYLE_TEMPLATE, { fetch, wait: async () => {}, log })
    expect(result.origins).toEqual(DEFAULT_STYLE_ORIGINS)
    expect(result.fallback).toBeInstanceOf(Error)
    const warning = log.mock.calls.map(c => c[0] as string).find(m => m.includes('WARNING'))
    expect(warning).toContain(DEFAULT_STYLE_ORIGINS.join(' '))
  })

  it('keeps the hosts the styles named when only the TileJSON keeps timing out', async () => {
    const { fetch } = fakeFetch({ ...allStyles(() => ok(style)), [tileJsonUrl]: [timeout()] })
    const result = await mapOriginsOrFallback(DEFAULT_STYLE_TEMPLATE, { fetch, ...quiet })
    expect(result.origins).toEqual(['https://buspilot.org', 'https://maps.karida.jp', 'https://tile.openstreetmap.jp', 'https://tiles.example.net'])
    expect(result.fallback).toBeInstanceOf(Error)
  })

  it('falls back, without more tries, when the tile host refuses the build machine', async () => {
    const { fetch, calls } = fakeFetch({ ...allStyles(() => ok(style)), [tileJsonUrl]: [status(403)] })
    const log = vi.fn()
    const result = await mapOriginsOrFallback(DEFAULT_STYLE_TEMPLATE, { fetch, wait: async () => {}, log })
    expect(result.origins).toEqual(['https://buspilot.org', 'https://maps.karida.jp', 'https://tile.openstreetmap.jp', 'https://tiles.example.net'])
    expect(calls.filter(c => c === tileJsonUrl)).toHaveLength(1)
    expect(log).toHaveBeenCalledOnce()
    expect(log.mock.calls[0]![0]).toContain('HTTP 403')
  })

  it('falls back to the known hosts when the default style itself is refused', async () => {
    const { fetch } = fakeFetch(allStyles(() => status(403)))
    const result = await mapOriginsOrFallback(DEFAULT_STYLE_TEMPLATE, { fetch, ...quiet })
    expect(result.origins).toEqual(DEFAULT_STYLE_ORIGINS)
  })

  it.each([
    ['a 404', () => status(404), /HTTP 404/],
    ['a page that is not JSON', notJson, /JSON/],
  ])('still fails on %s when another style was refused first', async (_name, final, message) => {
    const { fetch: answer } = fakeFetch({ ...allStyles(() => status(403)), [styleUrls[3]!]: [final()] })
    // The final answer comes later than the 403s.
    const fetch = vi.fn(async (url: string) => {
      if (url === styleUrls[3]) await new Promise(resolve => setTimeout(resolve, 20))
      return answer(url)
    })
    await expect(mapOriginsOrFallback(DEFAULT_STYLE_TEMPLATE, { fetch, ...quiet })).rejects.toThrow(message)
  })

  it('still fails when a style was refused and a TileJSON is gone', async () => {
    const { fetch } = fakeFetch({ ...allStyles(() => ok(style)), [styleUrls[0]!]: [status(403)], [tileJsonUrl]: [status(404)] })
    await expect(mapOriginsOrFallback(DEFAULT_STYLE_TEMPLATE, { fetch, ...quiet })).rejects.toThrow(/HTTP 404/)
  })

  it('keeps every host it could read when one style and one TileJSON are refused', async () => {
    const other = 'https://other.example.net/tiles.json'
    const two = { ...style, sources: { ...style.sources, more: { type: 'vector', url: other } } }
    const { fetch } = fakeFetch({ ...allStyles(() => ok(two)), [styleUrls[0]!]: [status(403)], [other]: [status(403)], [tileJsonUrl]: [ok(tileJson)] })
    const result = await mapOriginsOrFallback(DEFAULT_STYLE_TEMPLATE, { fetch, ...quiet })
    expect(result.origins).toEqual([
      'https://buspilot.org', 'https://cdn.example.net', 'https://maps.karida.jp', 'https://other.example.net', 'https://tile.openstreetmap.jp', 'https://tiles.example.net',
    ])
    expect(result.fallback).toBeInstanceOf(Error)
  })

  it('stops the other requests once one fails for good', async () => {
    // One style answers 404 at once; the others keep timing out and would
    // retry, but must stop instead of keeping the build alive.
    const answers = allStyles(timeout)
    answers[styleUrls[0]!] = [status(404)]
    const { fetch, calls } = fakeFetch(answers)
    const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, ms)
      signal?.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(signal.reason)
      })
    })
    await expect(mapOriginsOrFallback(DEFAULT_STYLE_TEMPLATE, { fetch, wait, log: () => {}, backoffMs: 10_000 }))
      .rejects.toThrow(/HTTP 404/)
    expect(calls).toHaveLength(4) // one try each, no retries
  })

  it('does not fall back when the default style answers 404', async () => {
    const { fetch } = fakeFetch(allStyles(() => status(404)))
    await expect(mapOriginsOrFallback(DEFAULT_STYLE_TEMPLATE, { fetch, ...quiet })).rejects.toThrow(/HTTP 404/)
  })

  it('does not fall back when the default style is a page that is not JSON', async () => {
    const { fetch } = fakeFetch(allStyles(notJson))
    await expect(mapOriginsOrFallback(DEFAULT_STYLE_TEMPLATE, { fetch, ...quiet })).rejects.toMatchObject({ retryable: false })
  })

  it('does not fall back when a style cannot be parsed', async () => {
    const broken = { ...style, sources: { osm: { type: 'vector', tiles: [42] } } }
    const { fetch } = fakeFetch(allStyles(() => ok(broken)))
    await expect(mapOriginsOrFallback(DEFAULT_STYLE_TEMPLATE, { fetch, ...quiet })).rejects.toThrow(TypeError)
  })

  it('allows only the hosts of a custom style, not the known ones', async () => {
    const custom = 'https://maps.example.com/style.json'
    const { fetch } = fakeFetch({ [custom]: [ok({ sources: { osm: { type: 'vector', tiles: ['https://tiles.example.com/{z}/{x}/{y}.pbf'] } } })] })
    expect((await mapOriginsOrFallback(custom, { fetch, ...quiet })).origins).toEqual(['https://maps.example.com', 'https://tiles.example.com'])
  })

  it('does not fall back for a custom style', async () => {
    const custom = 'https://maps.example.com/style.json'
    const { fetch } = fakeFetch({ [custom]: [timeout()] })
    await expect(mapOriginsOrFallback(custom, { fetch, ...quiet })).rejects.toThrow(/timeout/)
  })

  it('does not fall back when a custom style is refused', async () => {
    const custom = 'https://maps.example.com/style.json'
    const { fetch } = fakeFetch({ [custom]: [status(403)] })
    await expect(mapOriginsOrFallback(custom, { fetch, ...quiet })).rejects.toThrow(/HTTP 403/)
  })
})
