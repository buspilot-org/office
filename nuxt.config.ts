// Buspilot Office. A static single-page app (no server rendering):
// every request to Supabase runs with the signed-in staff member's own
// session, so row-level security decides what they may read and change.
import brand from './app/assets/brand/colors.json'
// Applies the screen colours chosen in this browser before the first paint.
import { themeScript } from './app/utils/themeScript'
import { DEFAULT_MAP_STYLE_URL } from './app/utils/mapStyle'
import { fileURLToPath } from 'node:url'

// A path relative to this file. Office can be used as a Nuxt layer (office#113):
// another app `extends` it, and there `~/` in this config means the other
// app's folder, not Office's. Files in app/ may keep using `~/`, which Nuxt
// resolves relative to the layer they are in.
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

// Vuetify themes from the Buspilot brand tokens (app/assets/brand/).
// error is the brand's calm crimson (brand#4 D1), not Vuetify's red.
function vuetifyColors(c: typeof brand.light) {
  return {
    'error': c.error,
    'on-error': c.onStatus,
    'primary': c.primary,
    'on-primary': c.onPrimary,
    'secondary': c.primaryStrong,
    'on-secondary': c.onPrimary,
    'background': c.background,
    'on-background': c.text,
    'surface': c.surface,
    'on-surface': c.text,
    'success': c.onTime,
    'on-success': c.onStatus,
    // Warnings (delays, stale positions) use the brand's delayed colour.
    'warning': c.delayed,
    'on-warning': c.onStatus,
    // The other brand tokens, for components that take a theme colour.
    'accent': c.accent,
    'on-accent': c.onAccent,
    'primary-tint': c.primaryTint,
    'on-primary-tint': c.onPrimaryTint,
    'text-muted': c.textMuted,
    'border': c.border,
    'arriving': c.arriving,
    'on-arriving': c.onAccent,
    'unknown': c.unknown,
    'on-unknown': c.onStatus,
  }
}

export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  ssr: false,
  devtools: { enabled: false },

  // Always a plain static build. Without this, Nitro detects Cloudflare's
  // build environment (Workers Builds) and switches to its cloudflare-module
  // server preset, which redirects `wrangler deploy` away from wrangler.jsonc
  // to a generated config with a server entry this SPA doesn't have.
  nitro: { preset: 'static' },

  modules: ['@nuxt/eslint', '@nuxtjs/supabase', '@nuxtjs/i18n', 'vuetify-nuxt-module'],

  css: [
    '@mdi/font/css/materialdesignicons.css',
    'maplibre-gl/dist/maplibre-gl.css',
    here('./app/assets/fonts.css'),
    here('./app/assets/brand/tokens.css'),
    here('./app/assets/main.css'),
    here('./app/assets/map-controls.css'),
  ],

  app: {
    head: {
      htmlAttrs: { lang: 'ja' },
      title: 'Buspilot',
      meta: [
        { name: 'robots', content: 'noindex' },
        // The browser bar colour (theme-color): server/plugins/theme-color.ts.
      ],
      script: [{ innerHTML: themeScript, tagPosition: 'head' }],
      link: [
        // favicon.ico holds 16, 32 and 48 px.
        { rel: 'icon', href: '/favicon.ico', sizes: 'any' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' },
      ],
    },
  },

  runtimeConfig: {
    public: {
      // MapLibre style (office#43): the Buspilot style, never a tile host, so
      // the tiles behind it can change. {lang} becomes ja or en, {dark}
      // "-dark" on a dark screen (app/utils/mapStyle.ts). Another style for
      // local development: NUXT_PUBLIC_MAP_STYLE_URL, with or without them.
      mapStyleUrl: DEFAULT_MAP_STYLE_URL,
      // Link the rider app opens from an invite QR code. {code} is replaced.
      // The code is in the fragment, so it never reaches a server log.
      riderJoinUrl: 'https://buspilot.org/join#code={code}',
      // Public pages of stops and routes (buspilot.org/s/<code>, /r/<code>),
      // the origin printed in QR sheets (office#40).
      publicSiteUrl: 'https://buspilot.org',
      // A vehicle position older than this (seconds) during an active trip is
      // reported as stale on the Today page.
      stalePositionSeconds: 120,
      // Where Buspilot Crew sends positions: the engine's position URL
      // (https://engine.buspilot.org/v1/positions), part of the phone setup QR
      // code ("Connect a phone"). Empty: no QR code.
      positionsUrl: '',
      // The engine's base URL (https://engine.buspilot.org) for the Status
      // page's system check (NUXT_PUBLIC_ENGINE_URL). Empty: taken from
      // positionsUrl without /v1/positions.
      engineUrl: '',
      // Where the operators' published timetables are (server#44), without the
      // feed code: the public address of the gtfs service's feeds bucket.
      // Empty: they have no public address, and the "Timetable data" page
      // says that nothing is published yet.
      feedsUrl: '',
      // The address of the public API (server#452) that an operator's own
      // systems ask with an API key, with its version (…/v1). Empty: the
      // "Connect other systems" page says that keys do not work yet.
      publicApiUrl: '',
      // Deprecated old name (NUXT_PUBLIC_TRACCAR_URL), used only while
      // positionsUrl is empty, so a build with the old variable keeps working.
      traccarUrl: '',
      // Cloudflare Turnstile site key for the sign-in page (office#70): public,
      // like the Supabase publishable key. Empty: no captcha (local
      // development, or a project where captcha is off).
      turnstileSiteKey: '',
      // How often an open tab checks whether a newer build is deployed
      // (office#80, plugins/new-version.client.ts): a small static file,
      // every 10 minutes. NUXT_PUBLIC_BUILD_CHECK_SECONDS at build time
      // shortens it to try the bar (README, "New version bar"); minimum 10.
      buildCheckSeconds: 600,
    },
  },

  supabase: {
    // The generated database types (`pnpm db:types`).
    types: here('./app/types/database.types.ts'),
    // SUPABASE_URL and SUPABASE_KEY (publishable key) from the environment.
    redirect: true,
    redirectOptions: {
      login: '/login',
      callback: '/confirm',
      exclude: ['/login'],
    },
    // Static SPA: the session lives in the browser only.
    useSsrCookies: false,
  },

  i18n: {
    locales: [
      { code: 'ja', language: 'ja-JP', name: '日本語', files: ['ja.json', 'vuetify-ja.ts'] },
      { code: 'en', language: 'en-US', name: 'English', files: ['en.json', 'vuetify-en.ts'] },
    ],
    defaultLocale: 'ja',
    strategy: 'no_prefix',
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'buspilot_locale',
      fallbackLocale: 'ja',
    },
  },

  vuetify: {
    // Vuetify's useLayout clashes with Nuxt's; components import what they need.
    moduleOptions: { importComposables: false },
    vuetifyOptions: {
      icons: { defaultSet: 'mdi' },
      defaults: {
        VTextField: { density: 'compact', variant: 'outlined' },
        VTextarea: { density: 'compact', variant: 'outlined' },
        VSelect: { density: 'compact', variant: 'outlined' },
        VAutocomplete: { density: 'compact', variant: 'outlined' },
      },
      theme: {
        defaultTheme: 'system',
        themes: {
          light: {
            dark: false,
            colors: vuetifyColors(brand.light),
          },
          dark: {
            dark: true,
            colors: vuetifyColors(brand.dark),
          },
        },
      },
    },
  },

  typescript: {
    strict: true,
  },
})
