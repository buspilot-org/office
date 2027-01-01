// Writes .output/public/_headers after `nuxt generate`.
//
// Cloudflare serves the static build with these headers (Workers static
// assets read _headers like Pages does). The Content Security Policy only
// allows what the console needs:
// - scripts from this site, plus the build's inline scripts (Nuxt's runtime
//   config and the screen colours script, app/utils/themeScript.ts), allowed
//   by their SHA-256 hashes, which are computed here from the built pages;
// - API, Realtime and Storage requests to the configured Supabase project;
// - the map style (by default the Buspilot style on buspilot.org) and every
//   host it loads glyphs, sprites, TileJSON and tiles from; this script reads
//   the styles (ja and en, light and dark) to find them, so a new tile host
//   behind the style needs only a new build (scripts/map-origins.mjs). If the
//   host does not answer or refuses the build machine (403), the default
//   style falls back to its known hosts with a build warning; a custom style
//   fails the build;
// - the engine's system check (Status page), at engineUrl or, without one,
//   the host of positionsUrl;
// - Cloudflare Turnstile (script and its frame), only when the build has a
//   Turnstile site key (the sign-in captcha, office#70). Cloudflare serves
//   this whole site already, so this adds no party that could not already
//   change every page.
// Inline styles stay allowed: Vuetify sets its theme with a <style> element
// and style attributes.

import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mapOriginsOrFallback } from './map-origins.mjs'

const out = '.output/public'

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '_nuxt' ? [] : htmlFiles(path)
    return name.endsWith('.html') ? [path] : []
  })
}

// Inline scripts that CSP checks: no src attribute. That includes the import
// map (type="importmap"), which CSP treats like a script. JSON data blocks
// (application/json, application/ld+json) are not executed and need no hash.
// The hashes change with every build (the config contains the build ID), so
// they must come from the same build that is deployed.
const hashes = new Set()
for (const file of htmlFiles(out)) {
  const html = readFileSync(file, 'utf8')
  // The browser bar tags (server/plugins/theme-color.ts) must be there, and
  // before the screen colours script, which sets them before the first paint.
  const bars = [...html.matchAll(/<meta name="theme-color"/g)].map(m => m.index)
  const themeScriptAt = html.indexOf('<script>try{var t=localStorage')
  if (bars.length !== 2 || themeScriptAt < 0 || bars.some(i => i > themeScriptAt)) {
    throw new Error(`${file}: expected 2 theme-color tags before the screen colours script, found ${bars.length}`)
  }
  for (const [, attrs, body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\bsrc=/.test(attrs)) continue
    const type = attrs.match(/\btype="([^"]*)"/)?.[1]
    if (type && /json$/.test(type)) continue
    hashes.add(`'sha256-${createHash('sha256').update(body).digest('base64')}'`)
  }
}
if (hashes.size === 0) throw new Error(`no inline script found in ${out}; did nuxt generate run?`)

// The Supabase project and the map style as the build embedded them (Nuxt's
// runtime config in index.html), so the policy always matches the build,
// whether the values came from .env, SUPABASE_URL or NUXT_PUBLIC_* variables.
const config = readFileSync(join(out, 'index.html'), 'utf8').match(/window\.__NUXT__\.config=([\s\S]*?)<\/script>/)?.[1]
if (!config) throw new Error('runtime config not found in index.html')

function embeddedOrigin(pattern, name) {
  const url = config.match(pattern)?.[1]
  try {
    return new URL(url).origin
  }
  catch {
    throw new Error(`${name} in the built config is not a URL: ${JSON.stringify(url)}; set it for the build`)
  }
}

const supabase = embeddedOrigin(/supabase:\{url:"([^"]*)"/, 'supabase.url (SUPABASE_URL)')
const realtime = supabase.replace(/^http/, 'ws')
// The style's host and the hosts the style loads from (tiles, glyphs,
// sprites). The style URL may hold {lang} and {dark} (app/utils/mapStyle.ts).
embeddedOrigin(/mapStyleUrl:"([^"]*)"/, 'mapStyleUrl (NUXT_PUBLIC_MAP_STYLE_URL)') // must be a URL
const mapStyleTemplate = config.match(/mapStyleUrl:"([^"]*)"/)[1]
let map
try {
  // Retries on its own; for the default style it falls back to the style's
  // known hosts, with a warning in the build log.
  map = (await mapOriginsOrFallback(mapStyleTemplate)).origins.join(' ')
}
catch (e) {
  throw new Error(`could not read the map style to find its tile hosts (${e.message}); the policy would block the map`, { cause: e })
}

// The engine, if the build knows it (optional: without it the Status page
// says it is not available).
function optionalOrigin(pattern) {
  const url = config.match(pattern)?.[1]
  if (!url) return null
  try {
    return new URL(url).origin
  }
  catch {
    return null
  }
}
// Like engineBaseUrl (app/utils/systemStatus.ts): a positions URL counts only
// when it ends in /v1/positions.
const engine = optionalOrigin(/engineUrl:"([^"]+)"/) ?? optionalOrigin(/positionsUrl:"([^"]+\/v1\/positions\/?)"/)

// Turnstile (keep in step with TURNSTILE_ORIGIN in app/utils/turnstile.ts).
const turnstile = /turnstileSiteKey:"[^"]+"/.test(config) ? 'https://challenges.cloudflare.com' : null

const csp = [
  `default-src 'self'`,
  `script-src 'self' ${[...hashes].join(' ')}${turnstile ? ` ${turnstile}` : ''}`,
  `style-src 'self' 'unsafe-inline'`,
  `img-src 'self' data: blob: ${supabase} ${map}`,
  `font-src 'self'`,
  `connect-src 'self' ${supabase} ${realtime} ${map}${engine ? ` ${engine}` : ''}`,
  // MapLibre runs its workers from blob: URLs.
  `worker-src 'self' blob:`,
  // The Turnstile check runs in a frame; nothing else may be framed.
  `frame-src ${turnstile ?? "'none'"}`,
  `object-src 'none'`,
  `base-uri 'self'`,
  `form-action 'self'`,
  `frame-ancestors 'none'`,
].join('; ')

const headers = `# Written by scripts/write-headers.mjs after nuxt generate. Do not edit.
/*
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  X-Robots-Tag: noindex
`
// No long-lived Cache-Control for /_nuxt/*: with the SPA fallback, a chunk
// that a newer deploy removed is answered with index.html, and an "immutable"
// rule would make browsers keep that HTML under the chunk's URL for a year.
// Cloudflare's default (revalidate with ETag) is cheap enough.

// Cloudflare's limit for one header line in _headers.
for (const line of headers.split('\n')) {
  if (line.length > 2000) throw new Error(`_headers line longer than 2,000 characters: ${line.slice(0, 60)}…`)
}

writeFileSync(join(out, '_headers'), headers)
console.log(`wrote ${out}/_headers (${hashes.size} inline script hash${hashes.size === 1 ? '' : 'es'})`)
