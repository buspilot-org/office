// The route a trip drove, as files for map software (office#34). The engine
// keeps it per finished trip (public.trip_track, server#43): a simplified
// line whose M value is each point's time (Unix seconds). The files name the
// trip and the vehicle; there is no field for the driver.
import type { TrackPoint } from './wkb'

export interface DrivenRoute {
  /** The trip as people know it, for example "7:40 Morning route A". */
  name: string
  vehicle: string
  serviceDate: string
  startedAt: string
  endedAt: string
  points: readonly TrackPoint[]
}

export type RouteFormat = 'gpx' | 'geojson'

const time = (seconds: number | null) => (seconds === null ? null : new Date(Math.round(seconds * 1000)).toISOString())
/** About 0.1 m, finer than any GPS position. */
const degrees = (n: number) => Number(n.toFixed(6))

export function drivenRouteGeoJson(route: DrivenRoute): string {
  const times = route.points.map(p => time(p.time))
  return JSON.stringify({
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: {
        name: route.name,
        vehicle: route.vehicle,
        service_date: route.serviceDate,
        started_at: route.startedAt,
        ended_at: route.endedAt,
        // One time per point: GeoJSON has no place of its own for it. This
        // is the name common GPX converters use and map tools know.
        coordTimes: times.every(t => t !== null) ? times : undefined,
      },
      geometry: { type: 'LineString', coordinates: route.points.map(p => [degrees(p.lng), degrees(p.lat)]) },
    }],
  }, null, 2)
}

function xml(text: string): string {
  return text
    // Characters XML 1.0 does not allow at all.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function drivenRouteGpx(route: DrivenRoute): string {
  const points = route.points.map((p) => {
    const at = time(p.time)
    return `      <trkpt lat="${degrees(p.lat)}" lon="${degrees(p.lng)}">${at ? `<time>${at}</time>` : ''}</trkpt>`
  })
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Buspilot Office" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <trk>',
    `    <name>${xml(route.name)}</name>`,
    `    <desc>${xml(`${route.serviceDate} ${route.vehicle}`)}</desc>`,
    '    <trkseg>',
    ...points,
    '    </trkseg>',
    '  </trk>',
    '</gpx>',
    '',
  ].join('\n')
}

export function drivenRouteFile(route: DrivenRoute, format: RouteFormat): { text: string, type: string } {
  return format === 'gpx'
    ? { text: drivenRouteGpx(route), type: 'application/gpx+xml' }
    : { text: drivenRouteGeoJson(route), type: 'application/geo+json' }
}
