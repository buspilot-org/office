# Buspilot admin console

Web app for operator staff of [Buspilot](https://buspilot.org), a bus tracking service for privately operated buses (schools, kindergartens, driving schools, hotel shuttles, sports clubs): set up routes and schedules, run the day, manage vehicles and invite codes, and post announcements.

Built with Nuxt on the Supabase backend in [buspilot-org/server](https://github.com/buspilot-org/server). Japanese first, with English.

## What it does

| Screen | For | What |
|---|---|---|
| Today | all staff | Today's trips per vehicle (status, current stop, delay), warnings (off route, stale position), what the schedule says when the engine has not created the day's trips yet, national holiday; live (one-off) trips with planned stops, audiences and visibility: create, edit, cancel (a save is one call, `save_live_trip()`, all or nothing). Drivers see only their vehicles' trips (filtered by the server) and create live trips for their own vehicles. While the tab is visible it reads today's trips and vehicle positions every 30 s, live trips on later days every 10 minutes, and the rest once a day or after a save (office#115, `utils/todayRefresh.ts`) |
| Routes and stops | owners, editors | Routes with colour and visibility; per route the stops in pattern order (a stop served twice is listed twice) on a MapLibre map. A pattern's stops and times are saved in one call (`save_pattern_stops()`, server#77; refused with a plain reason while a trip of it runs, or when someone else saved first). A pattern no longer used is archived instead of deleted (`trip_pattern.archived_at`, server#78): hidden from the route page, the schedule and the rider app, shown again and used again on request. For a public route: printable QR sheets for the route or a stop (A6, A5, A4; PDF, and the QR code alone as PNG) with the short-code link `buspilot.org/r|s/<code>?src=<sheet id>`, scans per sheet in totals, and a new code when a sheet leaked (old sheets stop working) |
| Schedule | owners, editors | Trips per pattern, "copy with another start time", calendars with weekdays, validity, exceptions as date ranges and the national holidays they skip or serve, preview "which trips run on date X" (asked from the server, `service_days()`) |
| Vehicle bookings | all staff; booking: owners, editors and staff with the booking role | Who uses which of the operator's own vehicles when (office#86, server#156): week view with one row per vehicle, month calendar with one colour per vehicle, a list by day (the default on phones), in the operator's time zone. Bookings (vehicle, start and end, purpose, optional driver, contact person) and blocks (inspection, repairs) in `vehicle_booking`; a clash is shown in plain words before saving ("Bus 2 is already booked 12/4 08:00–17:00 for …", read from the calendar) and again when the database refuses one (`23P01`, no overlaps). Cancel and undo (`cancelled_at`; the booking stays in the history). The log after the trip (km, fuel, notes) through `log_vehicle_booking()`, by the booking's driver or a booker. Staff without the booking role see the calendar read only; drivers see other people's names only where `list_staff()` gives them (their own) |
| Vehicles | owners, editors | Vehicles with their current state and drivers (`driver_vehicle`); the tracker ID (`vehicle.traccar_device_id`) is read-only (set by the Buspilot team) and shown only for vehicles with an installed tracker (no sign-in, or an ID set). The number of buses the operator runs (`set_declared_buses()`, owners; editors see it), pauses per vehicle (`pause_vehicle()`, `end_vehicle_pause()`, owners: from today or later, a running pause ends yesterday, one from today or later is cancelled; a paused vehicle still drives), and a preview of which vehicles count this or last month (`vehicle_month_usage()`, office#88, server#168). A notice when the plan's vehicle limit is reached, and one per vehicle paused all month that ran on its 3 free days (one more day and it counts) or more (it counts this month; office#94, also on the Plan page) |
| Plan | owners, editors | The operator's plan, what it includes, and what is used: vehicles that count today and days with trips this month (`operator_plan_usage()`, office#90, server#182). While limits are not enforced it says that everything is available. Refusals by plan limits (errcode 54000, hint `plan:<key>:<limit>`) get plain messages everywhere (`utils/limits.ts`) |
| Support | owners | Let Buspilot support edit for 7 or 30 days, end it now, past requests, and the list of support's changes in plain words (`grant_support_access()`, `end_support_access()`, `support_change`; office#96, server#189). While support may edit, owners and editors see a banner on every page. A support account sees the operators it may edit (`my_support_operators()`) as an editor, with a banner that its changes are recorded; the drivers page (staff list) is hidden from it |
| Audiences and invite codes | owners, editors | Audiences with routes and map permission, member counts (never who), invite codes shown once with QR code and a printable ja/en sheet, revoke (optionally with the memberships made with the code, in one transaction) |
| News | owners, editors | Posts in the operator's languages for an audience or route, with a category (cancellation, delay, general, event; riders mute push per category) and templates ("no bus today", "delayed by about … minutes"), publish and expiry times; links and contact information |
| Drivers and assistants | owners, editors | Drivers with their vehicles and who is in a shift, then the owners and editors. Names from `list_staff()` (owners also see emails and who has not used the operator yet). Owners invite staff by email with a role (`invite-staff` Edge Function: new addresses get an invitation email in Japanese and English, existing accounts just get the role), give names that show until a person uses the operator with a name of their own, remove staff, and let drivers book vehicles (`staff_role.can_book`; owners and editors always may) |
| Account menu | all staff | Your own display name (`set_staff_display_name()`), shown to other staff in Office and in the shift log |
| Operator settings | owners | Display name per language, languages, time zone, default visibility, brand colour with contrast check, logo and cover image uploaded to Storage (`operator-branding` bucket) |

Every request runs with the signed-in staff member's own Supabase session, so the database's row-level security decides what they can read and change. The navigation only mirrors those rules.

## Development

You need Node.js 26 (see `.node-version`; Nuxt also runs on 24.15+), pnpm, and a running local Supabase from a clone of [buspilot-org/server](https://github.com/buspilot-org/server) (`npx supabase start` there; it loads the demo school seed).

```bash
pnpm install
cp .env.example .env
pnpm dev
```

The console runs on <http://localhost:3100>. `.env.example` holds the local stack's URL and publishable key; nothing secret belongs in `.env`.

### A local staff account

Sign-in uses an email one-time code; the console never creates accounts. Create a user in Studio (<http://127.0.0.1:55323>, Authentication → Add user, with "auto confirm") and give it a role at the demo school, as in the server README:

```sql
insert into public.staff_role (operator_id, user_id, role)
values ('d0000000-0000-4000-8000-000000000001', '<auth user id>', 'owner');
```

Emails go to Mailpit (<http://127.0.0.1:55324>): the sign-in email carries the 6-digit code (server template `supabase/templates/magic_link.html`). If it only has a link, the local stack was started with an older server checkout; restart it from an up-to-date clone (`npx supabase stop && npx supabase start` in `../server`).

### Scripts

| Command | Does |
|---|---|
| `pnpm dev` | Development server on port 3100 |
| `pnpm lint` | ESLint (`@nuxt/eslint`) |
| `pnpm typecheck` | `vue-tsc` through `nuxt typecheck` |
| `pnpm test` | Vitest: unit tests (`tests/unit`) and component tests in a Nuxt environment (`tests/components`) |
| `pnpm test:e2e` | Playwright against the local Supabase seed (see below) |
| `pnpm generate` | Static site in `.output/public`, with the `_headers` file (CSP). This is what Cloudflare deploys. (`pnpm build` builds the same files without `_headers`; use `generate`.) |
| `pnpm db:types` | Regenerate `app/types/database.types.ts` from the local database (with all of the server's migrations applied), then apply `scripts/db-types-fixups.mjs` for what the generator cannot see (columns a trigger fills, function values that can be null). `DB_TYPES_URL` points it at another local database, for example a stack with only the server's main branch |

### End-to-end tests

The Playwright tests run against the demo school of the local seed. They create three test accounts with the local secret key (owner, editor and driver sessions that global setup makes with admin codes, plus an owner and a driver that sign in through the login page), then: sign in, open the demo route, create an invite code; create a post with a category; revoke a code together with a rider's membership; reissue a code (new code on the printable sheet, old code revoked, the rider who joined with it stays); upload a logo; assign the driver to a vehicle; create, edit and cancel a live trip with planned stops and an audience; edit a live trip with a following rider (a time change keeps the stop and the subscription, a reached stop is locked, a reorder warns first); set an earliest start on a live trip, see it again, be stopped from putting it after the last stop, and remove it (office#67; the server refuses it too); a driver creates a live trip for their vehicle; and checks that RLS refuses a driver editing another vehicle's trip (also through `save_live_trip()`) and an editor uploading branding images, and that a refused stop removal leaves the whole save undone. Everything they create is labelled `e2e …` (or belongs to the test accounts) and removed afterwards, so they can run against a local database that other work uses too. `shifts.spec.ts` covers the shift features (office#19): choosing a driver's vehicles and removing a driver; the owner-only sign-in switch (editors see it disabled); the phone setup QR payload; the alcohol check template and a checklist of our own (create, edit, delete); and the shift log built through the real RPCs (a driver starts a shift, an editor joins, then takes over, the driver fails the alcohol check), with the failed check confirmed and the CSV exports checked. It also checks that drivers cannot open these pages or read other people's records. `bus-phone.spec.ts` covers the QR code for a phone that stays in one bus (vehicle-app#34, server#50; needs `issue_vehicle_phone_id` in the local database): the code is made on first use, shown again unchanged, replaced after a warning, a vehicle with another tracker asks first, vehicles that need sign-in have no button, and editors see the code too. `alcohol-check.spec.ts` covers the choice of alcohol check (buspilot-org/server#36): switching to the short self-declaration shows the warning that it does not meet the legal duty, checks the hours, saves and rebuilds the checklists, then switches back to the full record; the operator's setting and the alcohol checklists' names and on/off switches are put back afterwards (their questions are rebuilt, so item IDs change). `print-sheet.spec.ts` covers QR sheets for public places (office#40; needs server migrations `20261209100000` and `20261210100000` in the local database): an `e2e …` public route gets a sheet whose row carries its short code, the PDF and the QR PNG download with code-and-sheet names, scans show as totals, a new code retires the sheet, and a private route offers no QR code and says why. `stops.spec.ts` covers stops on their own (office#50): a stop is created on the Stops page by placing it on the map, a route's stops are chosen from the operator's stops (a new stop placed next to existing ones names them, and one of them is taken instead), and a stop that a route uses cannot be deleted (the page names the route) until it is taken off that route; a route pattern that a timetable trip uses cannot be deleted (office#53), and once the trip is gone it is deleted while its stops stay. `route-editor.spec.ts` covers the route editor's one-call save (office#57; needs server migrations `20261212100000` and `20261213100000`): a reorder, a removal and a stop added at the end in one request; while a trip runs, a removal is refused with what can be saved now and a time change goes through; when someone else saved first, the page says so and shows the latest list; and archiving a pattern (office#55): refused while a timetable trip uses it, offered when a recorded run keeps it from being deleted, hidden from the route page and the schedule picker, shown again and used again. `SCREENSHOTS=1` writes its light and dark screenshots to `docs/screenshots/route-editor-*`. `staff.spec.ts` covers staff management (server#32): an owner invites a new address through the `invite-staff` Edge Function (the person shows as "not active here yet" until they sign in and open the operator; inviting again changes nothing), names replace the id labels, a name the owner gives makes way for the person's own name once they use the operator, everyone sets their own name in the account menu, owners remove an editor but not themselves, and editors see names without emails and cannot invite. `bookings.spec.ts` covers vehicle bookings (office#86; needs server migration `20261231100000_vehicle_booking.sql`), on an `e2e …` vehicle of its own: an owner books, sees a clash named before saving and when the database refuses one (a block added meanwhile), and cancels; an owner lets a driver book and takes it back; a driver sees the calendar read only and writes the log after their trip. `live-trip-row.spec.ts` covers the live trip rows on Today (office#16): a trip that follows a route shows the route's stop count, when it left and the next stop's time (or that times appear once it leaves), and a trip with planned stops shows their count and first and last planned time; `SCREENSHOTS=1` writes `docs/screenshots/live-trip-rows-ja-light.png` and `-dark.png`. `route-arrows.spec.ts` shows the demo route in several colours on light and dark maps (office#46; the colour is swapped in the API response, the database is not touched) and checks the map draws without errors; with `SCREENSHOTS=1` it writes the contact sheet `docs/screenshots/route-arrows.png`, to check that the direction chevrons stand out. The local stack must serve the server's Edge Functions (`npx supabase start` in the server clone does). Everything they create is labelled `e2e …` (or belongs to the test accounts) and removed afterwards, so they can run against a local database that other work uses too.

```bash
pnpm exec playwright install chromium
SUPABASE_SECRET_KEY=$(cd ../server && npx supabase status -o json | jq -r .SECRET_KEY) pnpm test:e2e
```

They build the static site (`pnpm generate`) and serve it with `wrangler dev` on port 3100, the same way Cloudflare serves office.buspilot.org (SPA fallback, `_headers`), unless a console already runs there (or set `E2E_BASE_URL`). The Supabase URL and key come from `.env`. A local Supabase serves Storage over http, which `operator.branding` rejects (https URLs only), so locally the logo test checks the upload and the console's warning instead of saving.

### Configuration

| Variable | Default | |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_KEY` | — | Supabase API URL and publishable key |
| `NUXT_PUBLIC_MAP_STYLE_URL` | `https://buspilot.org/maps/styles/buspilot-{lang}{dark}.json` | MapLibre style. The Buspilot style (buspilot-org/brand `maps/`, served by the website); `{lang}` becomes `ja` or `en` by the screen language, `{dark}` becomes `-dark` on dark screen colours. Office never names a tile host, so the tiles behind the style can change. Another style for local development works with or without the placeholders, but our route labels use the style's fonts `MPLUSRounded1c-Medium` and `-Bold`, so its glyph host must serve them. |
| `NUXT_PUBLIC_PUBLIC_SITE_URL` | `https://buspilot.org` | Origin of the public stop and route pages in printed QR sheets (`/s/<code>`, `/r/<code>`) |
| `NUXT_PUBLIC_RIDER_JOIN_URL` | `https://buspilot.org/join#code={code}` | Link in invite QR codes; the code sits in the fragment, so it does not reach server logs |
| `NUXT_PUBLIC_STALE_POSITION_SECONDS` | `120` | Age after which a position during a trip counts as stale |
| `NUXT_PUBLIC_POSITIONS_URL` | — | Where the vehicle app sends positions: the engine's position URL (production `https://engine.buspilot.org/v1/positions`). It goes into the phone setup QR code ("Connect a phone", payload key `traccarUrl`); without it, Office shows no code. |
| `NUXT_PUBLIC_ENGINE_URL` | from `NUXT_PUBLIC_POSITIONS_URL` | The engine's base URL (`https://engine.buspilot.org`) for the Status page (system check, server#31). Empty: the positions URL without `/v1/positions`. The build adds its origin to the Content Security Policy (`connect-src`). Without either, the Status page says it is not available. |
| `NUXT_PUBLIC_TRACCAR_URL` | — | Deprecated old name, used only while `NUXT_PUBLIC_POSITIONS_URL` is empty. Remove it once the new variable is set. |
| `NUXT_PUBLIC_TURNSTILE_SITE_KEY` | — | Cloudflare Turnstile site key for the captcha on the sign-in page (office#70). Public, like the publishable key. With it, the sign-in page shows the check and sends its token with the code request, and the build allows Turnstile in the Content Security Policy (`script-src`, `frame-src`). Empty: no captcha. Set it before captcha is turned on for the Supabase project, or sign-in stops working (see "Sign-in captcha" below). |

The console is a static single-page app (`ssr: false`); `NUXT_PUBLIC_*` values are read at build time for a static deployment.

## Hosting

The console runs at **https://office.buspilot.org** as a Cloudflare Worker with static assets (`wrangler.jsonc`, Worker `buspilot-office`). There is no Worker script: Cloudflare serves the files of `.output/public` directly, and unknown paths get `index.html` (`not_found_handling: "single-page-application"`), so the Vue router shows the page.

- **Deploys:** Workers Builds builds this repository. A push to `main` deploys to production at office.buspilot.org only (`workers_dev: false`). Build command `pnpm generate`, deploy command `pnpm exec wrangler deploy`. For other branches set the **preview command** to `pnpm exec wrangler preview`; each branch then gets a stable preview URL on `workers.dev` (sent with `X-Robots-Tag: noindex`). Previews never change the custom domain.
- **Build variables** (Worker settings → Build → Variables, not in the repository): `SUPABASE_URL` and `SUPABASE_KEY` of the hosted project (buspilot-demo). Both are public by design; row-level security protects the data. Previews are built with the same variables, so a branch preview talks to the same project, and preview URLs are public; put them behind Cloudflare Access if that matters.
- **Security headers:** `pnpm generate` runs `scripts/write-headers.mjs`, which writes `.output/public/_headers`. It sets a Content Security Policy that allows only:
  - this site;
  - the Supabase project the build embedded (read from the built runtime config, HTTPS and Realtime);
  - the map style host and every host the style loads glyphs, sprites, TileJSON and tiles from (today `buspilot.org` and `tile.openstreetmap.jp`). The script reads all four style variants (`scripts/map-origins.mjs`), so the build needs network access and fails if a style cannot be read;
  - Nuxt's two inline scripts (runtime config and import map), by their SHA-256 hashes computed from the built pages;
  - only when the build has a Turnstile site key: Turnstile's script and frame (`challenges.cloudflare.com`). Without one, no frames at all.

  It also sets `nosniff`, a referrer policy, a permissions policy and `noindex`. Two consequences:
  - When the style moves to another tile host, Office needs a new build (the policy is fixed at build time); until then its maps stay blank.
  - Branding images must be on the project's own Storage, since other image hosts are blocked.
- **Try it locally like production:** `pnpm generate` (with `.env` or `SUPABASE_URL`/`SUPABASE_KEY` set), then `pnpm exec wrangler dev` serves the build with the same headers (http://localhost:8787). The end-to-end tests run against it with `E2E_BASE_URL`.
- **Sign-in captcha** (office#70, server#10): Supabase Auth can require a Cloudflare Turnstile token for every code request. Office sends one when `NUXT_PUBLIC_TURNSTILE_SITE_KEY` is set; while captcha is off for the project, Supabase ignores it. So the order is: deploy Office with the site key, then turn captcha on. The secret key belongs to the Supabase project only, never to Office. The check is in Managed mode: most people see only a short "checking" line. A token works once, so the page starts a new check after each request. To try it locally, use Cloudflare's test keys: site key `1x00000000000000000000AA` (always passes) or `3x00000000000000000000FF` (always asks for a click), with the secret `1x0000000000000000000000000000000AA` in the local Supabase's captcha settings.
- **New version bar** (office#80): Office tabs stay open for days. Every 10 minutes (`buildCheckSeconds` in `nuxt.config.ts`), and when the tab comes back into view, an open tab reads `/_nuxt/builds/latest.json` and compares its id with the running build's. When they differ, a bar above the page says that a new version is available and offers **Reload**. Office never reloads by itself, so nothing typed into a form is lost; the bar stays until the person reloads. The next navigation (a menu link, or a save that opens another page) also loads the page fresh (Nuxt's own behaviour). A script chunk that fails to load after a deploy reloads the target page during a navigation; outside one, Office checks `latest.json` at once and shows the bar. Nuxt's own hourly check stays as a backup; it stops working after a deploy behind the single-page fallback, because the running build's `builds/meta/<id>.json` then comes back as `index.html`. Code: `app/plugins/new-version.client.ts`, `app/components/NewVersionBar.vue`.

  Manual check, all local: build twice with a short interval, `NUXT_PUBLIC_BUILD_CHECK_SECONDS=10 pnpm exec nuxt generate`, keeping a copy of `.output/public` after each build (two build ids, see `_nuxt/builds/latest.json`). Serve the first copy with a single-page fallback like Cloudflare's (`pnpm exec wrangler dev` after `pnpm generate`, or any static server that answers unknown paths with `index.html`) and open `/login`. Replace the served files with the second copy: within the interval the bar appears. **Reload** then runs the second build (`window.__NUXT__.config.app.buildId`) and the bar is gone.
- **After the first deploy**, check that the headers also reach SPA routes: `curl -I https://office.buspilot.org/routes` should show the `content-security-policy` header.

### Layout

`app/pages` one file per screen, `app/components` dialogs and shared pieces (map, QR code, invite sheet, translatable text field), `app/composables` operator and role state, `app/utils` pure logic (calendars, times in the operator's time zone, WKB geometry from PostgREST, contrast, warnings) with unit tests, `i18n/locales` ja (default), en.

## Contributing

Every pull request gets at least one thorough self-review before merge; see the [Buspilot agent policy](https://github.com/buspilot-org/.github/blob/main/docs/agent-policy.md).

## License

[GNU Affero General Public License v3.0](LICENSE)

The brand colour tokens in `app/assets/brand/` (`colors.json`, `tokens.css`) are covered by this licence too. "Buspilot", バスパイロット and the Arrival logo are used as trademarks of the Buspilot service; this licence grants no right to use them. The name, logo and icons (`public/favicon.*`, `public/apple-touch-icon.png`, `public/icon-*.png`) are all rights reserved; forks must replace them with their own. The M PLUS Rounded 1c font in `public/fonts/` is licensed under the [SIL Open Font License 1.1](public/fonts/OFL.txt).
