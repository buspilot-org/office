import { describe, expect, it, vi } from 'vitest'
import { drivenRouteGeoJson, drivenRouteGpx } from '../../app/utils/drivenRoute'
import { downloadText, fileNamePart } from '../../app/utils/download'
import { parseWkb, tryParseTrack } from '../../app/utils/wkb'

/** An EWKB line as PostgREST returns it: little endian, SRID 4326, x y [m]. */
function ewkbLine(points: number[][], m = true): string {
  const dims = m ? 3 : 2
  const view = new DataView(new ArrayBuffer(13 + points.length * dims * 8))
  view.setUint8(0, 1)
  view.setUint32(1, 2 + 0x20000000 + (m ? 0x40000000 : 0), true)
  view.setUint32(5, 4326, true)
  view.setUint32(9, points.length, true)
  points.flat().forEach((v, i) => view.setFloat64(13 + i * 8, v, true))
  return [...new Uint8Array(view.buffer)].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase()
}

// 2026-12-22 07:40:00 and 07:41:30 JST.
const T1 = Date.UTC(2026, 11, 21, 22, 40, 0) / 1000
const T2 = T1 + 90
const LINE = ewkbLine([[135.1953, 34.7067, T1], [135.19150049, 34.7024, T2]])

const route = () => ({
  name: '7:40 朝 A & <B>',
  vehicle: 'Bus "1"',
  serviceDate: '2026-12-22',
  startedAt: '2026-12-21T22:40:00+00:00',
  endedAt: '2026-12-21T22:41:30+00:00',
  points: tryParseTrack(LINE)!,
})

describe('tryParseTrack', () => {
  it('reads the time of each point', () => {
    expect(tryParseTrack(LINE)).toEqual([
      { lng: 135.1953, lat: 34.7067, time: T1 },
      { lng: 135.19150049, lat: 34.7024, time: T2 },
    ])
    // The plain parser still gives the line without times.
    expect(parseWkb(LINE)).toEqual({ type: 'LineString', coordinates: [[135.1953, 34.7067], [135.19150049, 34.7024]] })
  })
  it('skips the height of a point (x y z m)', () => {
    // Two points as ISO WKB, LineString ZM (3002), little endian.
    const view = new DataView(new ArrayBuffer(9 + 64))
    view.setUint8(0, 1)
    view.setUint32(1, 3002, true)
    view.setUint32(5, 2, true)
    ;[1, 2, 50, T1, 3, 4, 60, T2].forEach((v, i) => view.setFloat64(9 + i * 8, v, true))
    const hex = [...new Uint8Array(view.buffer)].map(b => b.toString(16).padStart(2, '0')).join('')
    expect(tryParseTrack(hex)).toEqual([{ lng: 1, lat: 2, time: T1 }, { lng: 3, lat: 4, time: T2 }])
  })
  it('has no times on a line without M', () => {
    expect(tryParseTrack(ewkbLine([[1, 2], [3, 4]], false))!.map(p => p.time)).toEqual([null, null])
  })
  it('is null without a line', () => {
    expect(tryParseTrack(null)).toBe(null)
    expect(tryParseTrack('zz')).toBe(null)
    expect(tryParseTrack('00000000013FF00000000000004000000000000000')).toBe(null)
  })
})

describe('driven route files', () => {
  it('writes GeoJSON with one time per point', () => {
    const f = JSON.parse(drivenRouteGeoJson(route())).features[0]
    expect(f.geometry).toEqual({ type: 'LineString', coordinates: [[135.1953, 34.7067], [135.1915, 34.7024]] })
    expect(f.properties).toEqual({
      name: '7:40 朝 A & <B>',
      vehicle: 'Bus "1"',
      service_date: '2026-12-22',
      started_at: '2026-12-21T22:40:00+00:00',
      ended_at: '2026-12-21T22:41:30+00:00',
      coordTimes: ['2026-12-21T22:40:00.000Z', '2026-12-21T22:41:30.000Z'],
    })
  })
  it('writes GPX with escaped names and times', () => {
    const gpx = drivenRouteGpx({ ...route(), name: `${route().name}\u0001` })
    expect(gpx).toContain('<name>7:40 朝 A &amp; &lt;B&gt;</name>')
    expect(gpx).toContain('<desc>2026-12-22 Bus &quot;1&quot;</desc>')
    expect(gpx).toContain('<trkpt lat="34.7067" lon="135.1953"><time>2026-12-21T22:40:00.000Z</time></trkpt>')
    expect(gpx.match(/<trkpt /g)).toHaveLength(2)
  })
})

describe('a route without times', () => {
  it('leaves them out', () => {
    const plain = { ...route(), points: route().points.map(p => ({ ...p, time: null })) }
    expect(JSON.parse(drivenRouteGeoJson(plain)).features[0].properties).not.toHaveProperty('coordTimes')
    expect(drivenRouteGpx(plain)).not.toContain('<time>')
  })
})

describe('downloadText', () => {
  it('keeps the byte order mark that lets Excel read Japanese CSV', async () => {
    let blob: Blob | undefined
    const make = vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      blob = b as Blob
      return 'blob:x'
    })
    vi.stubGlobal('document', { createElement: () => ({ click() {}, remove() {} }), body: { appendChild() {} } })
    downloadText('x.csv', '\uFEFF日時', 'text/csv;charset=utf-8')
    expect([...new Uint8Array(await blob!.arrayBuffer())].slice(0, 3)).toEqual([0xEF, 0xBB, 0xBF])
    vi.unstubAllGlobals()
    make.mockRestore()
  })
})

describe('fileNamePart', () => {
  it('cuts long names without leaving a dash or half an emoji', () => {
    expect(fileNamePart(`${'あ'.repeat(39)} x`)).toBe('あ'.repeat(39))
    expect(fileNamePart('🚌'.repeat(50))).toBe('🚌'.repeat(40))
  })

  it('keeps Japanese and drops what file systems refuse', () => {
    expect(fileNamePart(' 1号車 / 予備:A ')).toBe('1号車-予備-A')
    expect(fileNamePart('../..')).toBe('')
  })
})
