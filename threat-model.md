# Threat model — Buspilot Office

## 1.1 Header

- **Project**: Buspilot Office (buspilot-org/office): the operators' web
  console, a Nuxt single-page app built to static files and served by a
  Cloudflare Worker with static assets, with its build and its security
  headers. `office.buspilot.org`, the hosted deployment, is built from a
  separate repository that uses Office as a Nuxt layer and pins a commit
  from `main` (since 2026-12-10, buspilot-org/office#121); this repository
  no longer deploys and gets no preview builds.
- **Version binding**: commit `6881d18b4ab529badfe729c1566092085419197f` on
  `main` (2026-12-02, buspilot-org/office#62, "Read trip vehicle through the
  staff views"). The repository has no release tags, so the model is bound to
  the commit. A report against a later commit is triaged against the model as
  it stood at that commit. Revisions after it name the change they describe
  and are bound to its merge: bus screens (buspilot-org/office#132) and
  self-service sign-up (buspilot-org/office#126).
- **Date / author**: 2026-12-02, written for the maintainer, who answered
  the first wave of questions on 2026-12-02. Tracking:
  buspilot-org/office#60, part of buspilot-org/internal#29.
- **Generation metadata**: produced with AI assistance. Model/agent: Claude
  Opus 5.5 (`claude-opus-5-5`) in Claude Code; effort: default. Skills used:
  the Alpha-Omega `threat-model` plugin, version 1.2.1 at commit
  `192fd60cd0afe8851128ce4c68ed68c174c11948` (orchestrator plus
  `threat-model-recon`, `threat-model-surface`, `threat-model-interview` in
  draft-first mode, `threat-model-authoring`, `threat-model-backtest`,
  `threat-model-sidecar`), and the Geolonia question bank
  (`geolonia-skills:threat-model-geolonia`), sections A (hosted service, here
  a static app on Cloudflare Workers), C (multi-tenant service, as a client
  of one), E (GitHub Actions, only to record that the repository runs none of
  its own; revised 2026-12-10: its check, §1.9), F (infrastructure, used for `wrangler.jsonc`, Workers Builds and
  the `_headers` file) and G (meta). No MCP servers were used; two fresh
  read-only subagents reviewed the text (before wave 1 and before ready).
- **Reporting cross-reference**: a finding that violates a §1.11 property
  is reported privately through GitHub's private vulnerability reporting for
  this repository, which is enabled, as `SECURITY.md` says; not in a public
  issue. A finding that lands in §1.3 or §1.12 is closed citing this
  document.
- **Status**: accepted, 2026-12-02. The maintainer answered wave 1 (Q1–Q7)
  on 2026-12-02, accepting every proposed answer; the claims they ratified
  carry *(maintainer, 2026-12)* and no **inferred** or **assumption** tag
  remains. Closure constraint: an **inferred** claim may escalate a report but
  never close it, and an **assumption** closes only what the triage policy
  below permits. Revised 2026-12-02 (buspilot-org/office#64): HTTPS-only,
  `D-HTTP-SERVED` retired; the change is a zone setting, not a repository
  commit, so the version binding above is unchanged. Revised 2026-12-10
  (buspilot-org/office#121): the hosted deployment is built from a separate
  repository that pins a commit from `main`; `D-MERGE-IS-DEPLOY` became
  `D-PIN-IS-DEPLOY` and `P-PROD-FROM-MAIN` became `P-PROD-FROM-PINNED-MAIN`;
  previews and the fork row now describe this repository's own check
  (GitHub Actions, which also runs `pnpm generate` since
  buspilot-org/office#122).
  The code the model describes is unchanged, so the version binding stays;
  README "Hosting" is cited as it reads after buspilot-org/office#122.
  Revised 2026-12-16 (buspilot-org/office#133): bus screens
  (buspilot-org/office#131, merged as #132 at `461c3d8`): the dialog that
  makes a one-time code and disconnects a screen, and the shift log's mark;
  those claims are bound to `461c3d8`, the rest stays at the binding above.
  Revised 2026-12-21 (buspilot-org/office#126): self-service sign-up, the
  `staff-sign-up` family (the "Create an account" step on the sign-in page,
  the operator form on `/no-access`, the first steps on Today); those claims
  are bound to the merge of buspilot-org/office#126. File and line citations
  elsewhere were moved to where the cited code is now.
- **Triage policy**: `strict` (by maintainer ruling, 2026-12). Should an
  **assumption** be added in a later revision, it escalates and never
  closes. See §1.17.
- **Provenance legend**: *(documented, source)* = stated in the named source
  of this repository (README, `wrangler.jsonc` or `nuxt.config.ts` comments,
  a source file's header comment) or of the sibling server model;
  *(maintainer, YYYY-MM)* = confirmed by the maintainer in answer to this
  process; *(assumption, QN)* = a conservative default the author applies
  now, to be ratified by question `QN` in §1.18 (none present in this revision); *(inferred, QN)* = reasoned
  from code, settings or a live response without a committed statement, open
  as question `QN` in §1.18 (none present in this revision). The design notes in the private repository
  buspilot-org/internal are not cited: a reader of this public repository
  cannot check them (its issue internal#29 is named as the tracker only).
  README sources are cited by the heading or by the label of the bullet or
  table row that holds them (for example README "Deploys" is the "Deploys"
  bullet under "Hosting"; "Routes and stops" is that row of "What it does").
- **Glossary**: a short plain-language glossary is at the end of this
  document (Appendix A).
- **Confidence**: 200 documented / 51 maintainer / 0 inferred / 0
  assumption. Counted as the plugin's validator counts, over §1.2 to §1.19:
  one count per parenthesised tag, by its first kind; the tags in this header
  and its legend are not counted.
- **Backtest note**: no historical corpus was available; the backtest routed N synthesized cases only (N = 19). The repository has no advisories, no issues labelled security and no issues closed as "by design"; its one open code-scanning alert (a tag filter in the build script) is one of the synthesized cases. The 19 cases cover all 6 in-scope families, the out-of-scope seed (the server), and both project-specific dimensions, in 18 clusters. Dispositions: 4 `VALID`, 0 `VALID-HARDENING`, 2 `KNOWN-NON-FINDING`, 5 `BY-DESIGN: property-disclaimed`, 3 `OUT-OF-MODEL: adversary-not-in-scope`, 2 `OUT-OF-MODEL: trusted-input`, 1 `OUT-OF-MODEL: non-default-build`, 1 `OUT-OF-MODEL: dependency-contract`, 1 `OUT-OF-MODEL: unsupported-component`, 0 `MODEL-GAP`. Fail-safe figure: 0 of 0 historically-fixed items route to a closing disposition (there are none). 15 of 19 close outright, each licensed by a **documented** or **maintainer** claim; none escalates. The four that escalated in the draft (a deployment built with `pnpm build`, plain HTTP, a staff mailbox, a fork pull request) close since the maintainer's answers to wave 1; the cases were routed again after the wave. On 2026-12-02 the site became HTTPS-only (buspilot-org/office#64): the plain-HTTP case was routed again, from `BY-DESIGN: property-disclaimed` against `D-HTTP-SERVED` (retired; see `docs/threat-model-pilot-notes.md`) to `OUT-OF-MODEL: adversary-not-in-scope` (§1.10). No contradictions, because there is no historical call to contradict. The routing table is producer-side (`.threat-model/backtest.md`, ignored by git); the figures here are its only published part.
- **Sibling models**: the server model in buspilot-org/server
  (`threat-model.md`, accepted 2026-12-02 in buspilot-org/server#83) covers
  everything Office reaches on the server: row-level security, the RPCs, the
  `invite-staff`, `add-driver`, `sign-up-account` and `create-operator` Edge Functions
  (the last two as its components `edge-sign-up-account` and
  `edge-create-operator`), the Storage bucket policy, the Engine's staff
  endpoints. This model cites it by property ID (for example
  "server `P-TENANT-RLS`") and does not re-derive it. The rider app
  (buspilot-org/rider-app#65), the crew app (buspilot-org/vehicle-app#76)
  and the website (buspilot-org/website#36) get models of their own; the QR
  payloads that Office makes and they read are described here from Office's
  side.

Buspilot tracks privately operated buses (schools, kindergartens, driving
schools, hotel shuttles, sports clubs) and tells riders and parents when the
bus arrives. Office is where an operator's staff set up routes, stops,
schedules, vehicles, audiences, invite codes, news, drivers and checklists,
and watch the day. It is a static single-page app: every request to Supabase
runs with the signed-in staff member's own session, so the database's
row-level security decides what they may read and change *(documented,
`nuxt.config.ts` header; README "What it does": "The navigation only mirrors
those rules")*.

> **Triager quick-start.** Given an inbound finding:
> 0. Read the triage policy above (`strict`). It decides what an
>    **assumption** may do in step 8.
> 1. Locate the sink → look up its row in the §1.7 input-trust table (or the
>    §1.8 output statement, for "downstream may assume X" findings).
> 2. Locate the contract dimension → for numeric domain and representational
>    limits, failure/exception atomicity, recursive or cyclic topology,
>    callback/collaborator execution, serialization/reconstruction,
>    reference/object lifecycle, concurrency/reentrancy, resource
>    complexity, or the project-specific `x-script-injection` and
>    `x-tenant-isolation` dimensions, follow the component's row in the §1.7
>    matrix to its owning claim.
> 3. Check the required attacker capability and control kind against
>    §1.7/§1.10; distinguish data from size, rate, resource name, serialized
>    state and collaborator behaviour.
> 4. Check the affected component against §1.2/§1.3, and any required
>    configuration against §1.6.
> 5. If the root cause is on the server (row-level security, an RPC, the
>    Edge Function, the Engine), triage it against the server model; if it is
>    in a dependency or a platform (Supabase, Cloudflare, Nuxt, Vue,
>    MapLibre), apply §1.9.
> 6. Apply §1.17's precedence order, beginning with an exact §1.15 match.
> 7. Assign exactly one §1.17 disposition, citing the licensing section and
>    its provenance. If none fits, assign `MODEL-GAP` and trigger §1.16; do
>    not improvise.
> 8. **Before closing, check the provenance of the claim that licenses the
>    close.** This gate applies to every `OUT-OF-MODEL: *`, `BY-DESIGN: *`
>    and `KNOWN-NON-FINDING` route; `VALID` and `MODEL-GAP` are unaffected.
>    - **documented** or **maintainer** → close.
>    - **inferred** → **escalate, never close**, under either policy.
>    - **assumption** → escalate under `strict` (this model). Under `relaxed`
>      it licenses only a **provisional** close for `trusted-input`,
>      `adversary-not-in-scope`, `unsupported-component`,
>      `non-default-build` or a non-security-critical `property-disclaimed`.
>    - An **assumption** never closes `KNOWN-NON-FINDING`, a
>      security-critical `property-disclaimed` or `dependency-contract`.
>    - A disclaimer that rests on the **absence** of a statement never closes
>      a security-critical report, whatever its tag. §1.12 marks the basis of
>      each disclaimer.
>    Record the outcome as `closed`, `provisional` or `escalated` (§1.17).
>    An escalated finding keeps its disposition; it is not a `MODEL-GAP`.

## 1.2 Scope and intended use

Office is the staff console of the one hosted Buspilot service. It holds no
data and runs no code on a server of its own: Cloudflare serves the files of
`.output/public` from its asset store, unknown paths get `index.html`, and the
Vue router shows the page *(documented, `wrangler.jsonc` header: "Static
assets only: there is no Worker script"; README "Hosting")*. In the browser it
talks to the Supabase project the build names (the Data API, Auth, Storage
and the `invite-staff`, `add-driver`, `sign-up-account` and
`create-operator` Edge Functions), to the Engine's staff status endpoint
on the Status page, and to the map style and tile hosts *(documented, README
"Hosting", "Security headers")*.

What Office decides itself, and what this model therefore covers, is: the
bytes it ships and the headers they are served with; how staff sign in and
where the session is kept; what it renders and exports from data that other
people wrote; the QR codes and printed sheets it makes; and who can change
what reaches a deployment. Whether a staff member may read or change
a row is decided by the server (server `P-TENANT-RLS` and the RPCs' own
checks), never by Office *(documented, README "What it does": "the database's
row-level security decides what they can read and change. The navigation only
mirrors those rules")*. A report that a staff member can read or change
another operator's data, or more than their role allows, is a server report
even when it is found through Office (§1.3).

Office is AGPL and can be built for another Supabase project; a deployment
built with `pnpm generate` and served with the `_headers` file is supported on
the same terms as the hosted one when it meets §1.13 *(maintainer, 2026-12)*.

Roles, as this model uses them *(maintainer, 2026-12)*:

- **Staff member**: a Supabase Auth user with a role per operator in
  `staff_role` (`owner`, `editor`, `driver`), signed in with an email code
  *(documented, README "A local staff account": "Sign-in uses an email
  one-time code; the console itself never creates accounts")*. Accounts are made by
  the server: by an invitation, by an owner who adds a driver by name only
  (`add-driver`; such a driver never signs in to Office, only in Crew with a
  staff card on a shared phone), or, while self-service sign-up is open, by the
  `sign-up-account` function *(documented, `app/pages/login.vue` header:
  "Staff get an account when invited")*. Trusted for their own
  operator within their role; untrusted towards every other operator and
  towards staff of their own operator with another role.
- **Signed-in user without a role**: an account that exists (a former staff
  member, an email account made elsewhere, a new sign-up) but holds no role;
  Office shows `/no-access` *(documented, `app/middleware/access.global.ts`
  header)*. While sign-up is open, and when the account is not a support
  account, that page offers a form to register an operator, whose owner the
  person becomes *(documented, README "Self-service sign-up")*.
- **Visitor**: anyone who opens `office.buspilot.org` without a session; they
  get the sign-in page and the public static files, and, while sign-up is
  open, the "Create an account" step.
- **Holder of a printed or shown QR code**: a person who scans the phone
  setup code pinned in a depot, a public stop or route sheet, an invite
  sheet, or a bus phone's code.
- **Operator of the deployment** (the Buspilot team): holds merge rights on
  `main`, the hosting repository and its pin of Office, the Cloudflare
  account with the Worker and its build settings, and the Supabase project.
  Trusted; has already won.
- **Platforms**: Cloudflare (Workers static assets, Workers Builds, the
  edge), GitHub (this repository's check in GitHub Actions), Supabase, the
  npm registry, the map style and tile hosts. Trusted collaborators (§1.9).

### Component families

| Family | Representative entry point | Touches outside the process | In model |
| --- | --- | --- | --- |
| `spa` | the pages in `app/pages/`, their dialogs and `app/utils/`; every read and write through `@supabase/supabase-js`; the MapLibre maps; CSV exports | the Supabase project (Data API, RPCs, Storage, Edge Function), the map style and tile hosts | yes |
| `staff-sign-in` | `app/pages/login.vue`, `app/pages/confirm.vue`, the route middleware, sign-out; the session kept by `@nuxtjs/supabase` | Supabase Auth | yes |
| `staff-sign-up` | the "Create an account" step of `app/pages/login.vue`; the operator form (`app/components/OperatorSignUp.vue`) on `app/pages/no-access.vue`; the first steps on Today (`app/components/FirstSteps.vue`); `app/utils/signUp.ts` | the `sign-up-account` and `create-operator` Edge Functions, the `signup_open` RPC, Cloudflare Turnstile | yes |
| `qr-and-print` | invite QR codes and sheets, public stop and route sheets (PDF, PNG), the phone setup QR, the bus phone QR, all drawn in the browser (`app/utils/brandQr.ts`, `sheetCanvas.ts`) | none (files saved by the browser) | yes |
| `engine-status` | `app/pages/status.vue`: `GET /v1/staff/operators/:id/status` on the Engine | the Engine origin the build names | yes |
| `edge-assets` | the Worker `buspilot-office` (`wrangler.jsonc`), the `_headers` file, the SPA fallback, the custom domain, preview URLs | Cloudflare | yes |
| `build-deploy` | `pnpm generate` with `scripts/write-headers.mjs` and `scripts/map-origins.mjs`; this repository's check (`.github/workflows/check.yml`), which runs it on every pull request that is not a draft and every push to `main`; the deployment's build (for the hosted one, in the hosting repository from the pinned commit); build variables | the npm registry, the map style host, Cloudflare | yes |
| tests and tooling | `tests/`, `playwright.config.ts`, `vitest.config.ts`, `eslint.config.mjs`, `pnpm db:types` | a local Supabase | no (§1.3) |

## 1.3 Out of scope (explicit non-goals)

- **The hosting repository's own additions.** The pages, settings and build
  steps that the hosting repository adds to the Office layer for
  `office.buspilot.org` (plans and billing) are not this repository's code
  and are not covered here. That deployment uses the setup this model
  describes, including `pnpm generate` with Office's header script and
  preview builds, so Office's properties and disclaimers apply to it
  *(documented, README "Hosting": "The setup below is what office.buspilot.org uses")*.
- **The server.** Row-level security, grants, RPCs, the `invite-staff`,
  `add-driver`, `sign-up-account` and `create-operator` Edge Functions (whether sign-up is
  open, its Turnstile check, caps and one operator per person: server
  `P-SIGNUP-GATED`), the Storage policy of the `operator-branding` bucket, Supabase
  Auth settings and the Engine are covered by the server model (§1.1). A
  report that Office lets a user do something the server should refuse is a
  server report: Office's checks are for the user, not a control (§1.12
  `D-UI-NOT-A-CONTROL`) *(documented, README "What it does")*.
- **The other clients**: the rider app, the crew app and the website, which
  read the QR codes and links Office makes, have models of their own. What
  this model promises about a payload is what Office puts into it (§1.8).
- **Tests and tooling** (`tests/`, the Playwright and Vitest configs,
  editor and lint config, `pnpm db:types`): not shipped; the end-to-end tests
  use a local secret key against a local stack *(documented, README
  "End-to-end tests")*. A finding there is `OUT-OF-MODEL:
  unsupported-component`.
- **Cloudflare's and Supabase's platforms themselves**: trusted (§1.9). This
  project's settings for them are in scope where the repository holds them
  (`wrangler.jsonc`, `_headers`) and are operator configuration where it does
  not (§1.13).
- **Things not built** *(documented, README "What it does" and the open
  issues)*: machine translation of posts
  (no provider; `app/utils/translate.ts` header: "No provider is chosen
  yet"), GTFS import (buspilot-org/office#32), trip history
  across days (buspilot-org/office#17). A report about them is a §1.16
  trigger once they exist.
- **A staff member's own device and browser**: malware, a malicious browser
  extension, a shared computer left signed in, or someone reading the
  screen are out of layer.
- **The rights of the operator's own staff towards the operator**: an owner
  who removes the other owners, an editor who deletes routes. Office shows
  what the server allows each role; the operator chooses who gets which role.

## 1.4 Trust boundaries and data flow

```mermaid
flowchart LR
  subgraph Browser["Staff member's browser (office.buspilot.org origin)"]
    SPA[Office SPA] --- LS[(localStorage:\nsession, operator, theme)]
  end
  subgraph Cloudflare
    W[Worker static assets\n+ _headers]
    WB[Workers Builds]
  end
  subgraph Supabase["Supabase project"]
    AU[Auth] 
    PR[Data API + RPCs\nRLS]
    ST[Storage\noperator-branding]
    EF[invite-staff\nadd-driver]
    SU[sign-up-account\ncreate-operator]
  end
  TS[Cloudflare Turnstile]
  EN[Engine\n/v1/staff/…]
  MAP[Map style host\n+ tile hosts]
  GH[main on GitHub] -- pinned commit --> HR[hosting repository]
  HR --> WB --> W
  NPM[npm registry] --> WB
  MAP -. styles read at build .-> WB
  W -- HTML, JS, CSP --> SPA
  SPA -- email, code --> AU
  SPA -- publishable key + access token --> PR
  SPA -- access token --> ST
  SPA -- access token --> EF
  SPA -- email or operator form,\nTurnstile token --> SU
  SPA -- check in a frame --> TS
  SPA -- access token --> EN
  SPA -- style, tiles --> MAP
  SPA -- QR codes, PDF, PNG, CSV --> OUT[Paper, screens, files]
```

Boundaries, each a trust transition *(documented, README "Hosting", "What it
does"; `nuxt.config.ts` header)*:

1. **Cloudflare → browser.** The browser runs whatever the Worker serves for
   `office.buspilot.org`, under the Content Security Policy in `_headers`
   (§1.11 `P-CSP-SCRIPTS`). Whoever can change what is deployed controls the
   console and every session in it.
2. **Browser → Supabase.** Every request carries the publishable key and, once
   signed in, the staff member's access token; row-level security and the RPCs
   decide (server `P-TENANT-RLS`). Office holds no other key (§1.11
   `P-SESSION-OWN-RIGHTS`).
3. **Data → screen, file and paper.** Text that other people wrote (staff of
   the same operator, the operator's settings) is shown, exported to CSV and
   drawn onto printed sheets (§1.11 `P-NO-RAW-HTML`, `P-CSV-DEFUSED`).
4. **Browser → Engine.** The Status page sends the access token to the
   Engine origin fixed at build time (§1.11 `P-TOKEN-ONLY-TO-BUILD-ORIGINS`).
5. **Browser → map hosts.** The map style and its tiles are loaded from hosts
   the style names, limited by the CSP to the hosts the build found and the known hosts of the
   default style
   (§1.12 `D-MAP-REQUESTS`).
6. **Office → QR code holders.** QR codes and sheets leave the browser on
   paper or screens and are read by people and by the other Buspilot apps
   (§1.8).
7. **GitHub `main` → production.** A commit on `main` reaches
   `office.buspilot.org` when the operator moves the hosting repository's pin
   to it; Workers Builds then builds and deploys that repository
   (§1.12 `D-PIN-IS-DEPLOY`). A self-hosted deployment has its own path.
8. **Browser → sign-up functions.** While the server's `signup_open()` is
   true, a visitor sends an email address and a Turnstile token (action
   `sign-up`) to `sign-up-account`, which answers `ok` whether or not the
   address has an account and sends no email; the person then signs in with
   the usual code. A signed-in person without a role sends the operator form
   and a token (action `create-operator`) with their own session to
   `create-operator`. The server decides everything (server `P-SIGNUP-GATED`,
   `P-SIGNUP-NO-ACCOUNT-ORACLE`); Office only shows the forms
   (§1.11 `P-SIGNUP-FORMS-FAIL-CLOSED`) *(documented, README "Self-service
   sign-up")*.

Reachability preconditions:

- `spa`: reachable by any signed-in user with a staff role, for the
  operators they hold a role at; the data it shows is what the server returns
  to that user.
- `staff-sign-in`: reachable by anyone who opens the site, and through any
  link to the site (the path a visitor is sent back to after signing in).
- `staff-sign-up`: the account step by any visitor, the operator form by any
  signed-in user without a role, both only while the server says sign-up is
  open; the first steps by owners of an operator.
- `qr-and-print`: reachable by staff who can make a code (what the server lets
  their role read or create), and by anyone who later holds the code.
- `engine-status`: reachable by signed-in staff on the Status page.
- `edge-assets`: reachable by anyone on the internet over the site's host and
  preview URLs.
- `build-deploy`: reachable by whoever opens a pull request here (the
  check runs `pnpm generate` with a read-only token, no secrets and
  placeholder Supabase values), whoever can push to `main` (what a later pin
  can take), and whoever can move the pin or change the Worker's build
  settings in Cloudflare.

## 1.5 Assumptions about the environment

- **Runtime**: a current desktop or mobile browser with JavaScript, ES
  modules, `localStorage` and the Canvas API. No server code: no Worker
  script, no server rendering (`ssr: false`), Nitro's `static` preset
  *(documented, `wrangler.jsonc` header; `nuxt.config.ts` comments on `ssr`
  and `nitro.preset`)*. The one Nitro plugin (`server/plugins/theme-color.ts`)
  runs at build time only, writing tags into the generated HTML *(documented,
  `server/plugins/theme-color.ts` header)*.
- **Origin**: production is served only on the custom domain
  `office.buspilot.org`, not on `workers.dev`. This repository's branches get
  no preview. In the README's setup for a deployment, which the hosted one
  uses with its own branches, a branch's version
  uploaded with `wrangler versions upload` gets a preview URL on
  `workers.dev`, sent with `X-Robots-Tag: noindex`, built with the same build
  variables and so talking to the same Supabase project *(documented,
  `wrangler.jsonc` comments on `workers_dev` and `preview_urls`; README
  "Hosting", "Deploys", "Build variables")*.
- **Transport**: HTTPS to Supabase, the Engine and the map hosts; the phone
  setup and bus phone codes refuse non-HTTPS URLs except `http` on this
  computer *(documented, `app/utils/phoneSetup.ts` `checkUrl`: "'ok' for
  https, 'http' for http on this computer")*. The production host itself is
  HTTPS-only when read on 2026-12-02: it answers a plain `http://` request
  with a `301` to the same `https://` URL, and its HTTPS responses carry
  `Strict-Transport-Security: max-age=2592000` (one month, without
  `includeSubDomains` or preload); both are Cloudflare zone settings outside
  this repository *(maintainer, 2026-12)*.
- **Session**: `@nuxtjs/supabase` with `useSsrCookies: false`: "the session
  lives in the browser only", which with `supabase-js` means `localStorage`
  of the site's origin *(documented, `nuxt.config.ts` comment on
  `useSsrCookies`)*. The page to open after sign-in is kept in the
  `next` parameter of the sign-in address *(documented,
  `app/utils/signInTarget.ts`)*.
- **Build-time configuration**: `NUXT_PUBLIC_*` values, `SUPABASE_URL` and
  `SUPABASE_KEY` are read at build time and embedded in the static files;
  the CSP is computed from the same build *(documented, README
  "Configuration": "`NUXT_PUBLIC_*` values are read at build time for a static
  deployment"; `scripts/write-headers.mjs` header)*.
- **Concurrency**: several staff can edit the same operator at once; races
  are settled by the server (an optimistic lock on `save_pattern_stops`
  and `save_checklist`, one
  transaction per `save_live_trip`) *(documented, README "What it does",
  Routes and stops, Today)*.

### No-surprise side-effects inventory

Negative claims are tagged by how good the scan was. Commands run in the
modeled tree.

- **Outbound network, in the browser**: the Supabase project (Data API,
  Auth, Storage, Functions) through `@supabase/supabase-js`; the Engine's
  status endpoint (`app/pages/status.vue:48`); the map style and the hosts it
  names, through MapLibre; on the sign-in page and the operator form only,
  when the build has a Turnstile site key, Cloudflare Turnstile's script and
  frame (office#70, office#126);
  nothing else: no analytics, no error reporting, no other third-party
  scripts, and the fonts are served from this site *(maintainer, 2026-12)*. Search: `grep -rn "fetch(\|\$fetch\|XMLHttpRequest\|WebSocket\|sendBeacon" app server` — one `fetch` (the Status page);
  `grep -rn "analytics\|gtag\|sentry" app nuxt.config.ts` — 0 hits. The CSP
  also allows the Supabase Realtime (`wss:`) origin, which the code does not
  use: `grep -rn "\.channel(" app` — 0 hits.
- **Outbound network, at build time**: the npm registry (install), and the
  map style URL in its four variants plus the TileJSON documents they name,
  each with a 30-second timeout and up to four tries *(documented, `scripts/map-origins.mjs`
  header; README "Security headers": "the build needs network access and
  fails if a style cannot be read")*. The default style falls back to its
  known hosts when a host does not answer or refuses the build machine (403).
- **Browser storage**: `localStorage` holds the Supabase session, the
  selected operator ID (`buspilot_operator`), the screen colour choice
  (`buspilot_theme`) and the IDs of the operators whose first steps an owner
  hid (`buspilot_first_steps_hidden`, at most 20) *(documented,
  `app/components/FirstSteps.vue` header: "remembered per operator in this
  browser")*; a cookie holds the locale (`buspilot_locale`) *(documented, `app/composables/useOperator.ts`;
  `app/composables/useThemeMode.ts` header: "localStorage only, never sent";
  `nuxt.config.ts` `i18n.detectBrowserLanguage`)*. The
  stored operator ID is used only when it is one of the user's own
  memberships (`app/composables/useOperator.ts:116`).
- **Files**: Office writes no file itself; the browser saves the PDF, PNG and
  CSV files staff ask for (`saveBlob` at `app/utils/sheetCanvas.ts:229`;
  the CSV download in `app/pages/shifts.vue`) *(maintainer, 2026-12)*.
- **Storage writes**: branding images under `<operator id>/` in the
  `operator-branding` bucket, and deletion of the operator's replaced images
  after a save *(documented, `app/utils/branding.ts`
  `replacedBrandingPaths`: "Only files of the operator's own folder")*.
- **Storage reads**: the photos of a checklist record, when its answers are
  opened, through links that end after 60 seconds; the server decides who
  gets one (owners, editors and the person who took them), and Office keeps
  neither link nor picture (`app/composables/useChecklistPhotos.ts`).
- **Child processes, server code, scheduled jobs**: none in the app. The build
  runs Nuxt, `write-headers.mjs` and `map-origins.mjs` *(documented, README
  "Scripts", `pnpm generate`)*.
- **Logs**: Office logs nothing of its own; Cloudflare keeps request
  metadata for the site by its own rules (§1.8) *(maintainer, 2026-12)*.

## 1.6 Build-time and configuration variants

Support posture, not defaultness, controls routing. A defect in a supported
configuration is in-model even when the configuration is not the default.

| Knob | Where | Default | Effect on the model | Posture | Provenance |
| --- | --- | --- | --- | --- | --- |
| `pnpm generate` vs `pnpm build` | the deployment's build command | `pnpm generate` | only `generate` writes `_headers`; without it no CSP and no other security header is sent | `generate` is required for a deployment; `build` alone is unsupported for one | *(documented, README "Scripts": "`pnpm build` builds the same files without `_headers`; use `generate`")*; posture *(maintainer, 2026-12)* |
| `SUPABASE_URL`, `SUPABASE_KEY` | Worker build variables | none (required) | the project Office talks to and the key embedded in every page; the CSP allows that project's origin | the publishable key only; a secret or service-role key is unsupported (it would be published in the static files) | *(documented, README "Build variables": "Both are public by design; row-level security protects the data")*; posture *(maintainer, 2026-12)* |
| `NUXT_PUBLIC_MAP_STYLE_URL` | build variable | the Buspilot style on `buspilot.org` | the style host and every host the style loads from are added to the CSP | supported; another style for local development | *(documented, README "Configuration")* |
| `NUXT_PUBLIC_POSITIONS_URL`, `NUXT_PUBLIC_ENGINE_URL` | build variables | empty | the Engine origin in the setup QR codes and the CSP `connect-src`; empty: no phone QR codes and no Status page | supported | *(documented, README "Configuration")* |
| `NUXT_PUBLIC_TRACCAR_URL` | build variable | empty | used only while the positions URL is empty | deprecated | *(documented, README "Configuration": "Deprecated old name")* |
| `NUXT_PUBLIC_TURNSTILE_SITE_KEY` | build variable | empty | the sign-in page shows the Turnstile check and sends its token with the code request, and the sign-up forms send theirs (with their own action) to the server's sign-up functions; the CSP adds Turnstile's origin to `script-src` and `frame-src` | supported; empty means no captcha, and sign-in fails once captcha is on for the Supabase project | *(documented, README "Configuration", "Sign-in captcha")* |
| `NUXT_PUBLIC_RIDER_JOIN_URL` | build variable | `https://buspilot.org/join#code={code}` | the link in invite QR codes; the code is in the fragment | supported; a template that puts the code in the path or query is unsupported (it would reach server logs) | *(documented, README "Configuration": "the code sits in the fragment, so it does not reach server logs")*; posture *(maintainer, 2026-12)* |
| `NUXT_PUBLIC_PUBLIC_SITE_URL` | build variable | `https://buspilot.org` | the origin printed in public QR sheets | supported | *(documented, README "Configuration")* |
| `NUXT_PUBLIC_FEEDS_URL` | build variable | empty | the address of the published timetable that Office shows for copying; Office sends no request to it | supported, not security-relevant | *(documented, README "Configuration")* |
| `NUXT_PUBLIC_STALE_POSITION_SECONDS` | build variable | `120` | when Today calls a position stale | supported, not security-relevant | *(documented, README "Configuration")* |
| `workers_dev` | `wrangler.jsonc` | `false` | production only on the custom domain | supported as committed | *(documented, `wrangler.jsonc` comment: "Production only on the custom domain, not also on workers.dev")* |
| `preview_urls`, preview command | `wrangler.jsonc`; the deployment's Workers Builds settings | on; this repository has no preview command | with `wrangler versions upload` as the preview command, each branch's version gets a public `workers.dev` preview built with the production build variables | supported; `wrangler preview` (open beta) leaves out the asset settings; Cloudflare Access in front of previews is optional | *(documented, README "Deploys", "Build variables": "preview URLs are public; put them behind Cloudflare Access if that matters")* |
| `not_found_handling`, `html_handling` | `wrangler.jsonc` | `single-page-application`, `none` | unknown paths get `index.html` with the same headers | supported as committed | *(documented, `wrangler.jsonc` comments)* |
| zone settings: HTTP to HTTPS redirect, HSTS | Cloudflare dashboard, outside the repository | set when read (2026-12-02): `301` redirect, HSTS `max-age` one month | a `http://` request gets only the redirect, never the app; a browser that has seen the HSTS header sends no plain HTTP to the host while it lasts | supported as set; keeping both on is the operator's duty (`R-HTTPS-ONLY`) | *(maintainer, 2026-12)* |
| local development (`pnpm dev`, `wrangler dev`) | developer machine | — | no `_headers` with `pnpm dev`; the local stack's Storage is `http` | dev-only | *(documented, README "Development", "Try it locally like production")* |

## 1.7 Assumptions about inputs

### Per-input-operand trust table

Coverage: 32 rows. They cover the sign-in flow, the sign-up forms, the route middleware, the URL
paths and parameters, the data Office reads from the server and renders or
exports (grouped by who writes it), the values Office writes through the
server (grouped: the server decides), the branding upload, the QR payload
inputs, the Engine's status answer, the map style, browser storage, and the
build's inputs. The server's own inputs are in the server model.

| Entry point | Input operand | Attacker-controllable? | Control kind | Caller must enforce | Provenance |
| --- | --- | --- | --- | --- | --- |
| `/login` email step | email address | yes: any visitor | data, rate | none — `P-NO-ACCOUNT-HINT-IN-UI`; Supabase Auth's limits apply | *(documented, `app/pages/login.vue` comment: "Do not tell whether an account exists")* |
| `/login` code step | the one-time code | yes: any visitor | data, rate | none — server-side check by Supabase Auth; Office checks only the form (6–10 digits) | *(documented, `app/pages/login.vue` header: "Sign-in with an email one-time code (Supabase Auth). No passwords.")* |
| `/login` "Create an account" step | email address and the Turnstile token (action `sign-up`) | yes: any visitor, while sign-up is open | data, rate | none — server `P-SIGNUP-GATED`, `P-SIGNUP-NO-ACCOUNT-ORACLE`; Office shows the same note for every address (`P-NO-ACCOUNT-HINT-IN-UI`) | *(documented, `app/utils/signUp.ts` comment on `accountOutcome`: "the same for new and existing addresses")* |
| `/login`, `/no-access` | the answer of `signup_open()` | no: the server; a user can change it only in their own browser | data | none — it only shows or hides the forms (`P-SIGNUP-FORMS-FAIL-CLOSED`); the functions check it again | *(documented, `app/pages/login.vue` comment: "Sign-up is offered only while it is open; any error hides it")* |
| `/no-access` operator form | name, languages, time zone, optional referral code, the Turnstile token (action `create-operator`), the user's session | yes: any signed-in user without a role | data, rate | none — server `P-SIGNUP-GATED` (one operator per person, caps); Office's checks (name up to 100 characters, referral code 1–32 letters, digits or hyphens) are for the user (`D-CLIENT-CHECKS-ADVISORY`) | *(documented, `app/components/OperatorSignUp.vue` header: "The create-operator function checks everything again")* |
| `create-operator` answer | the new operator's ID | no: the server | data | trusted; Office selects it only after reloading the memberships, and `select` accepts only one of them (`P-SESSION-OWN-RIGHTS`) | *(documented, `app/pages/no-access.vue` comment on `created`: "load the memberships again and open Today")* |
| return path after sign-in | the `next` parameter of the sign-in address (from the link the visitor followed) | yes: whoever sends a staff member a link | data | none — `P-REDIRECT-SAME-SITE` | *(documented, `app/utils/signInTarget.ts` comment on `signInTarget`)* |
| any page | URL path and parameters (`/routes/:id`, `/audiences/:id`) | yes: whoever sends a link | resource-name | none — `P-SESSION-OWN-RIGHTS`: the server returns only rows the user may read | *(documented, README "What it does")* |
| route middleware | page `roles` meta, the user's role | yes: a signed-in staff member can change their own browser's state | data | none — `D-UI-NOT-A-CONTROL` | *(documented, `app/middleware/access.global.ts` comment: "RLS enforces the same rules on the data; this only keeps the navigation honest")* |
| Data API and RPC answers | text written by staff of the same operator (route, stop, vehicle, audience names, posts, checklist answers and notes, display names, live trip titles, notices to the crew, notes from the crew) | yes: any staff member of the operator, within their role | data | none — `P-NO-RAW-HTML`, `P-CSV-DEFUSED` | *(documented, `app/utils/shiftLog.ts` comment on `csvField`: "names and notes are typed by staff")* |
| Data API and RPC answers | notices written with an API key (title, body, end, push), and the key's name | yes: whoever holds a key with a notice permission; the key's name: owners | data | none — `P-NO-RAW-HTML`, `P-POST-AS-READ` | *(documented, README "News": "Posts that came through the public API name the key that sent them")* |
| Data API answers | operator settings (`name`, `branding` with logo and cover URLs, colour) | yes: owners of the operator | data | none — `P-NO-RAW-HTML`; images only from the CSP's `img-src` origins | *(documented, README "Operator settings"; README "Security headers": "Branding images must be on the project's own Storage")* |
| Data API answers | rows of another operator | no: the server refuses them (server `P-TENANT-RLS`) | — | trusted | *(documented, README "What it does")* |
| Data API answers | follows, devices, members | no: staff get counts only (server `P-STAFF-NO-FOLLOWS`); Office asks for member counts with `head: true` | — | trusted | *(documented, README "Audiences and invite codes": "member counts (never who)")* |
| table writes, RPCs (`save_live_trip`, `save_pattern_stops`, `save_weekly_shift`, `delete_weekly_shift`, `create_invite_code`, `revoke_invite_code`, `reissue_invite_code`, `issue_vehicle_phone_id`, `vehicle_trackers`, `issue_bus_screen_code`, `revoke_bus_screen`, `issue_shared_phone_code`, `remove_shared_phone`, `revoke_public_code`, `set_staff_display_name`, `create_alcohol_check_template`, `save_checklist`, `confirm_checklist_record`, `checklist_photos`, `mark_operator_seen`, `mark_own_sign_in`, `list_staff`, `list_staff_cards`, `staff_card_log`, `cancel_staff_card`, `service_days`, `resolve_public_code`, `publish_post_now`, `withdraw_late_message`, `set_readable_links`, `create_api_key`, `update_api_key`, `replace_api_key`, `end_api_key`, `list_api_keys`, `api_key_log`, `api_key_usage`) | every argument | yes: the signed-in user can send any value, with or without Office | data, resource-name, size | none — the server decides (server model); Office's form checks are for the user (`D-CLIENT-CHECKS-ADVISORY`) | *(documented, README "What it does")* |
| `invite-staff` Edge Function | `operator_id`, `email`, `role`, `display_name` | yes: any signed-in user | data, resource-name | none — server `P-INVITE-STAFF-OWNER-ONLY` | *(documented, README "Drivers and assistants")* |
| `add-driver` Edge Function | `operator_id`, `display_name` | yes: any signed-in user | data, resource-name | none — the server lets only owners of the operator add a driver by name, with a daily limit (server#393) | *(documented, `app/components/AddDriverDialog.vue` header; README "Drivers and assistants")* |
| `staff-card` Edge Function | `action`, `operator_id`, `user_id` | yes: any signed-in user | data, resource-name | none — the server lets only owners and editors of the operator make cards and start codes, at most 10 a day per person (server#391) | *(documented, `app/composables/useStaffCards.ts`; README "Drivers and assistants")* |
| branding upload | the file (type, size, content) | yes: owners | data, size | none — `D-CLIENT-CHECKS-ADVISORY`; the bucket's policy decides (PNG, JPEG, WebP, ≤ 2 MiB, own folder) | *(documented, `app/components/BrandingImageUpload.vue` header: "checked here before the upload and again by Storage")* |
| branding upload | object path `<operator id>/<kind>-<version>.<ext>` | yes: owners, by calling Storage directly | resource-name | none — the Storage policy (server) | *(documented, `app/utils/branding.ts` comment: "the first segment decides whose file it is (Storage policy)")* |
| branding deletion after a save | paths derived from the old and new URLs | yes: owners (they write `operator.branding`) | resource-name | none — Office deletes only paths under the operator's folder; the Storage policy decides | *(documented, `app/utils/branding.ts` `replacedBrandingPaths`: "Only files of the operator's own folder")* |
| invite QR and sheet | the plain invite code from `create_invite_code` / `reissue_invite_code` | no: generated by the server | data | trusted | *(documented, README "Audiences and invite codes": "invite codes shown once")* |
| phone setup QR (own phone) | Supabase URL and key, positions URL (build), operator ID and name (database) | the name: yes, owners | data | none — `P-SETUP-QR-NO-SECRET`; the name is cut to 100 characters | *(documented, `app/utils/phoneSetup.ts` header: "holds no secrets (publishable key only)")* |
| bus phone QR | the vehicle's phone ID from `issue_vehicle_phone_id` | no: generated by the server | data | trusted; the ID is a credential (`D-BUS-PHONE-QR-IS-CREDENTIAL`) | *(documented, `app/utils/busPhone.ts` header)* |
| shared phone setup QR | the values of the phone setup QR and the one-time code from `issue_shared_phone_code` (12 letters and digits, 30 minutes) | the phone's name: yes, owners and editors; the code: no, generated by the server; Office shows it only if it has the expected shape | data | trusted; the code is a credential while it works (`D-SHARED-PHONE-CODE-IS-CREDENTIAL`) | *(documented, `app/utils/sharedPhone.ts` header; `app/components/SharedPhoneSetup.vue` header: "The code lives only here")* |
| staff card print and start codes | the card's secret (26 letters and digits), card number and start code (6 digits, 7 days) from the `staff-card` function; the driver's and the operator's name | the names: yes, the driver and the owners; the rest: no, generated by the server; Office shows a card only if they have the expected shape | data | trusted; the card and its start code are a credential (`D-STAFF-CARD-IS-CREDENTIAL`); the names are text (`P-NO-RAW-HTML`) | *(documented, `app/utils/staffCard.ts` header; `app/components/StaffCardMakeDialog.vue` header: "a card is a key")* |
| bus screen dialog | the one-time code from `issue_bus_screen_code` (12 letters and digits, 30 minutes) | no: generated by the server; Office shows it only if it has the expected shape | data | trusted; the code is a credential while it works (`D-BUS-SCREEN-CODE-IS-CREDENTIAL`) | *(documented, `app/utils/busScreen.ts` header; `app/components/BusScreenDialog.vue` header: "The code lives only in this dialog")* |
| API key dialog | the key from `create_api_key` / `replace_api_key` (`bpk_…`) | no: generated by the server; Office shows it only if it has the expected shape | data | trusted; the key is a credential until it ends (`D-API-KEY-IS-CREDENTIAL`) | *(documented, `app/components/ApiKeySecret.vue` header; `app/components/ApiKeyDialog.vue` header: "It lives only in this dialog's memory")* |
| public stop and route sheet | the short code and sheet ID from the server; route and stop names | names: yes, editors | data | none — `P-PUBLIC-SHEET-ONLY-SHORT-LINK` | *(documented, `app/utils/printSheet.ts` header)* |
| Engine status answer | JSON body (`v: 1`) | no: the Engine, a trusted collaborator | collaborator-implementation | trusted for content; checked for format version only | *(documented, `app/utils/systemStatus.ts` header; `app/pages/status.vue:56`)* |
| map style at run time | style JSON, sprites, glyphs, tiles | no: the style host is trusted (the Buspilot website); tile hosts are trusted for content | collaborator-implementation | trusted; the CSP limits which hosts can be reached | *(documented, README "Configuration", `NUXT_PUBLIC_MAP_STYLE_URL`)* |
| `localStorage` | `buspilot_operator`, `buspilot_theme`, `buspilot_first_steps_hidden`, the session | only by script running in the origin or by the user | data | none — the operator ID is used only if it is one of the user's memberships; the theme only if `light` or `dark`; the hidden list only hides the first steps | *(documented, `app/utils/themeScript.ts`; `app/composables/useOperator.ts` `select`)* |
| sign-out | the session | no | — | trusted | *(documented, `app/layouts/default.vue` `signOut`)* |
| build variables | `SUPABASE_URL`, `SUPABASE_KEY`, `NUXT_PUBLIC_*` | no: the operator of the deployment | data | trusted (`R-BUILD-VARIABLES`) | *(documented, README "Build variables")* |
| build: map style | style JSON and TileJSON read at build time | no: the style host, trusted | collaborator-implementation | trusted: it decides which origins the CSP adds to `img-src` and `connect-src`, never `script-src` | *(documented, `scripts/write-headers.mjs` header; `scripts/map-origins.mjs` header)* |
| build: dependencies | packages from the npm registry per `pnpm-lock.yaml`; only `esbuild` and `workerd` may run install scripts | no: trusted collaborator | collaborator-implementation | trusted (§1.9); the check and the deployment's build install from the lockfile | *(maintainer, 2026-12)* |
| build: source | the commit the hosting repository pins, from `main` | push to `main` and moving the pin: no (trusted) | data | trusted (`D-PIN-IS-DEPLOY`) | *(documented, README "Hosting")* |
| build: pull requests from forks | the fork's code | yes, in this repository's check only: GitHub Actions runs it with a read-only token, no secrets and placeholder Supabase values; nothing built from it is deployed | data | none — the contributor without write access runs no code in a deployment's build | *(documented, `.github/workflows/check.yml` header: "No secrets; read-only token"; README "Hosting")* |

### Size, shape and rate

- Office sets no size limits of its own beyond form checks: display names and
  post texts are checked by the server; the setup QR cuts the operator name to
  100 characters, the bus phone QR cuts names to 30 and 50 *(documented,
  `app/utils/phoneSetup.ts:86`; `app/utils/busPhone.ts` header)*.
- Branding files: PNG, JPEG or WebP up to 2 MiB, checked by type, size and the
  first bytes before upload, and again by Storage *(documented,
  `app/components/BrandingImageUpload.vue` header)*.
- The Status page's Engine request times out after 10 seconds
  (`app/pages/status.vue:50`); each try of the build's style reads after 30 seconds
  *(documented, `scripts/map-origins.mjs` comment: "A stalled host must not
  hang the build for minutes")*.
- `_headers` lines are at most 2,000 characters, or the build fails
  *(documented, `scripts/write-headers.mjs` comment: "Cloudflare's limit for
  one header line in _headers")*.
- Rate limits on sign-in codes and on the Data API are Supabase's
  (server model).

### Contract-dimension matrix

One row per required dimension for every in-scope family, plus two
project-specific dimensions: `x-script-injection` (text from the database,
URLs or storage running as script or markup in the console) and
`x-tenant-isolation` (one operator's data reaching another operator's staff
through Office). A `disclaimed` row routes to a §1.12 ID; a `claimed` row to
a §1.11 ID.

| Component | Dimension | Status | Conditions / boundary | Routes to | Provenance |
| --- | --- | --- | --- | --- | --- |
| spa | numeric domain | disclaimed | times, offsets and counts are checked in forms for the user; the server decides | §1.12 `D-CLIENT-CHECKS-ADVISORY` | *(documented, README "What it does")* |
| spa | failure atomicity | claimed | multi-row saves are one server call each (`save_live_trip`, `save_pattern_stops`, `save_checklist`, `revoke_invite_code` with memberships); Office does not split them | §1.11 `P-SESSION-OWN-RIGHTS` | *(documented, README "What it does": "a save is one call, `save_live_trip()`, all or nothing")* |
| spa | recursive/cyclic topology | N/A — flat rows and small jsonb objects from the server | — | — | *(maintainer, 2026-12)* |
| spa | callback execution | N/A — no user-supplied code; the map style is trusted (§1.7) | — | — | *(maintainer, 2026-12)* |
| spa | serialization/reconstruction | claimed | PostgREST JSON and WKB geometry are parsed as data; nothing is evaluated | §1.11 `P-NO-RAW-HTML` | *(documented, README "Layout": "WKB geometry from PostgREST")* |
| spa | reference lifecycle | claimed | the selected operator is re-checked against the user's memberships on each load; a role removed on the server takes effect on the next load | §1.11 `P-SESSION-OWN-RIGHTS` | *(documented, `app/composables/useOperator.ts` header: "Roles come from `staff_role`")* |
| spa | concurrency/reentrancy | claimed | concurrent edits are settled by the server (optimistic lock, one transaction); Office shows the refusal | §1.11 `P-SESSION-OWN-RIGHTS` | *(documented, README "Routes and stops": "refused with a plain reason … or when someone else saved first")* |
| spa | resource complexity | disclaimed | the server returns at most `max_rows` (1000) per request; lists that must be complete (the shift log and its export) are read page by page up to 20,000 rows and say when more exist; the server bounds the rest | §1.12 `D-CLIENT-CHECKS-ADVISORY` | *(documented, `app/utils/paging.ts` header: "Lists that must be complete, such as the shift log and its CSV export for an inspection, are read page by page")* |
| spa | x-script-injection | claimed | staff text is rendered through Vue's escaped interpolation; the one `v-html` is the QR SVG built locally; link URLs are shown as text; CSV fields are defused | §1.11 `P-NO-RAW-HTML`, `P-CSV-DEFUSED` | *(documented, `app/components/QrCode.vue` comment: "SVG generated locally from our own string")* |
| spa | x-tenant-isolation | claimed | Office asks only for the selected operator's rows and holds no key beyond the user's session; the server enforces | §1.11 `P-SESSION-OWN-RIGHTS` | *(documented, `nuxt.config.ts` header)* |
| staff-sign-in | numeric domain | N/A — an email address and a 6–10 digit code | — | — | *(documented, `app/pages/login.vue` `verify`)* |
| staff-sign-in | failure atomicity | claimed | a failed code shows one message; no session is kept | §1.11 `P-NO-ACCOUNT-HINT-IN-UI` | *(documented, `app/pages/login.vue`)* |
| staff-sign-in | recursive/cyclic topology | N/A — flat form fields | — | — | *(maintainer, 2026-12)* |
| staff-sign-in | callback execution | N/A — no user-supplied code | — | — | *(maintainer, 2026-12)* |
| staff-sign-in | serialization/reconstruction | claimed | the return path is used only when it is a path on this site | §1.11 `P-REDIRECT-SAME-SITE` | *(documented, `app/utils/signInTarget.ts` comment on `signInTarget`)* |
| staff-sign-in | reference lifecycle | disclaimed | sign-out ends the person's sessions on all devices; an access token copied before stays valid until it expires | §1.12 `D-TOKEN-AFTER-SIGN-OUT` | *(maintainer, 2026-12)* |
| staff-sign-in | concurrency/reentrancy | N/A — one sign-in per browser tab | — | — | *(maintainer, 2026-12)* |
| staff-sign-in | resource complexity | N/A — limits are Supabase Auth's | — | — | *(documented, `app/pages/login.vue` comment on rate limits)* |
| staff-sign-in | x-script-injection | claimed | the session is in `localStorage`; the CSP is what keeps foreign script from reading it | §1.11 `P-CSP-SCRIPTS` | *(documented, `nuxt.config.ts` comment: "the session lives in the browser only")* |
| staff-sign-up | numeric domain | disclaimed | the name (up to 100 characters) and referral code (1–32 letters, digits or hyphens) are checked for the user; the server checks again | §1.12 `D-CLIENT-CHECKS-ADVISORY` | *(documented, `app/utils/signUp.ts` header: "The server checks everything again")* |
| staff-sign-up | failure atomicity | claimed | the account, and the operator with its owner, are each made by one function call; a failed reload after registering loads the app afresh instead of leaving the form | §1.11 `P-SESSION-OWN-RIGHTS` | *(documented, `app/pages/no-access.vue` comment: "The operator exists; a fresh load of the app reads it")* |
| staff-sign-up | recursive/cyclic topology | N/A — flat form fields and flat JSON answers | — | — | *(documented, `app/utils/signUp.ts` `operatorOutcome`)* |
| staff-sign-up | callback execution | N/A — no user-supplied code; the Turnstile script comes from Cloudflare (§1.9) | — | — | *(documented, README "Sign-in captcha")* |
| staff-sign-up | serialization/reconstruction | claimed | the functions' JSON answers are mapped to a fixed set of outcomes, anything else to "failed", and shown as fixed texts | §1.11 `P-NO-RAW-HTML` | *(documented, `app/utils/signUp.ts` header: "the answers of the two Edge Functions, turned into what the pages show")* |
| staff-sign-up | reference lifecycle | claimed | the new operator is opened only after the memberships are read again; the forms appear only while `signup_open()` answers true | §1.11 `P-SIGNUP-FORMS-FAIL-CLOSED` | *(documented, `app/pages/no-access.vue` comments)* |
| staff-sign-up | concurrency/reentrancy | N/A — one request per form at a time; a Turnstile token is taken before the request, so it is sent once | — | — | *(documented, `app/pages/login.vue` comment: "A token works only once")* |
| staff-sign-up | resource complexity | N/A — the caps and rate limits are the server's (server `P-SIGNUP-GATED`) | — | — | *(documented, README "Self-service sign-up")* |
| staff-sign-up | x-tenant-isolation | claimed | the first steps count routes, vehicles and drivers of the selected operator only, with the owner's session | §1.11 `P-SESSION-OWN-RIGHTS` | *(documented, `app/components/FirstSteps.vue` header)* |
| qr-and-print | numeric domain | claimed | names cut to fixed lengths; payload versions fixed (`v: 1`) | §1.11 `P-SETUP-QR-NO-SECRET` | *(documented, `app/utils/busPhone.ts` header)* |
| qr-and-print | failure atomicity | claimed | a code is not drawn when its inputs fail the checks (no position URL, a non-HTTPS URL, a secret key, a malformed phone ID) | §1.11 `P-SETUP-QR-NO-SECRET` | *(documented, `app/utils/phoneSetup.ts` `phoneSetupPayload`: "The QR payload, or what stops it")* |
| qr-and-print | recursive/cyclic topology | N/A — flat JSON payloads | — | — | *(maintainer, 2026-12)* |
| qr-and-print | callback execution | N/A — no user-supplied code | — | — | *(maintainer, 2026-12)* |
| qr-and-print | serialization/reconstruction | claimed | payloads are built with `JSON.stringify` from fixed keys; links with `encodeURIComponent` | §1.11 `P-PUBLIC-SHEET-ONLY-SHORT-LINK` | *(documented, `app/utils/printSheet.ts` `sheetUrl`; `app/utils/invite.ts` `inviteJoinUrl`)* |
| qr-and-print | reference lifecycle | claimed | a reissued invite code or a new public short code makes the old sheets stop working; a replaced phone ID stops the old bus phone | §1.11 `P-PUBLIC-SHEET-ONLY-SHORT-LINK` | *(documented, `app/utils/busPhone.ts` header; README "Routes and stops": "a new code when a sheet leaked (old sheets stop working)")* |
| qr-and-print | concurrency/reentrancy | N/A — drawn in the browser per request | — | — | *(maintainer, 2026-12)* |
| qr-and-print | resource complexity | N/A — fixed sizes (A6 to A4, 300 dpi) | — | — | *(documented, `app/utils/sheetCanvas.ts` `PRINT_DPI`)* |
| qr-and-print | x-tenant-isolation | disclaimed | the bus phone QR carries a credential and is shown to owners and editors | §1.12 `D-BUS-PHONE-QR-IS-CREDENTIAL` | *(documented, `app/utils/busPhone.ts` header: "only owners and editors see it")* |
| engine-status | numeric domain | N/A — codes from the Engine, shown as words | — | — | *(documented, `app/utils/systemStatus.ts` header: "Everything here is codes")* |
| engine-status | failure atomicity | claimed | an unknown format, a timeout or an error shows "cannot check"; a `401` shows "sign in again" | §1.11 `P-TOKEN-ONLY-TO-BUILD-ORIGINS` | *(documented, `app/pages/status.vue` comment: "A newer answer format this page does not know: say it cannot check")* |
| engine-status | recursive/cyclic topology | N/A | — | — | *(maintainer, 2026-12)* |
| engine-status | callback execution | N/A | — | — | *(maintainer, 2026-12)* |
| engine-status | serialization/reconstruction | claimed | JSON parsed and checked for `v: 1`; values rendered as text | §1.11 `P-NO-RAW-HTML` | *(documented, `app/pages/status.vue:56`)* |
| engine-status | reference lifecycle | N/A — one request per load | — | — | *(maintainer, 2026-12)* |
| engine-status | concurrency/reentrancy | N/A — stale answers are dropped (`isStale`) | — | — | *(documented, `app/composables/useOperatorLoader.ts` usage in `app/pages/status.vue`)* |
| engine-status | resource complexity | claimed | one request per load, 10-second timeout | §1.11 `P-TOKEN-ONLY-TO-BUILD-ORIGINS` | *(documented, `app/pages/status.vue:50`)* |
| edge-assets | numeric domain | N/A — static files | — | — | *(documented, `wrangler.jsonc` header)* |
| edge-assets | failure atomicity | claimed | every path, including the SPA fallback, is served with the same headers | §1.11 `P-CSP-SCRIPTS` | *(documented, `scripts/write-headers.mjs` writes one `/*` rule; README "After the first deploy")* |
| edge-assets | recursive/cyclic topology | N/A | — | — | *(maintainer, 2026-12)* |
| edge-assets | callback execution | N/A — no Worker script | — | — | *(documented, `wrangler.jsonc` header: "there is no Worker script")* |
| edge-assets | serialization/reconstruction | N/A — files served as built | — | — | *(documented, `wrangler.jsonc` header)* |
| edge-assets | reference lifecycle | disclaimed | an old chunk removed by a newer deploy is answered with `index.html`; no long-lived cache rule | §1.12 `D-CSP-FIXED-AT-BUILD` | *(documented, `scripts/write-headers.mjs` comment: "No long-lived Cache-Control for /_nuxt/*")* |
| edge-assets | concurrency/reentrancy | N/A | — | — | *(maintainer, 2026-12)* |
| edge-assets | resource complexity | N/A — Cloudflare serves the files | — | — | *(maintainer, 2026-12)* |
| edge-assets | x-script-injection | claimed | scripts only from the site and the build's inline-script hashes, plus Turnstile with a site key; no framing; no plugins | §1.11 `P-CSP-SCRIPTS` | *(documented, `scripts/write-headers.mjs` header)* |
| build-deploy | numeric domain | N/A | — | — | *(maintainer, 2026-12)* |
| build-deploy | failure atomicity | claimed | the build fails rather than ship a weaker policy: no inline script found, a style that cannot be read (the default style uses its known hosts when a host does not answer or refuses the build), a missing theme tag, a header line over 2,000 characters | §1.11 `P-CSP-SCRIPTS` | *(documented, `scripts/write-headers.mjs` errors: "the policy would block the map")* |
| build-deploy | recursive/cyclic topology | N/A | — | — | *(maintainer, 2026-12)* |
| build-deploy | callback execution | disclaimed | whatever is on `main` runs in every staff browser once the pin reaches it; install scripts of dependencies run in the build | §1.12 `D-PIN-IS-DEPLOY` | *(documented, README "Hosting")* |
| build-deploy | serialization/reconstruction | claimed | the CSP hashes are computed from the same build that is deployed | §1.11 `P-CSP-SCRIPTS` | *(documented, `scripts/write-headers.mjs` comment: "they must come from the same build that is deployed")* |
| build-deploy | reference lifecycle | N/A | — | — | *(maintainer, 2026-12)* |
| build-deploy | concurrency/reentrancy | N/A — Cloudflare runs the builds | — | — | *(maintainer, 2026-12)* |
| build-deploy | resource complexity | N/A | — | — | *(maintainer, 2026-12)* |

## 1.8 Assumptions and guarantees about outputs

| Output channel | Component | Taint | Downstream must not assume | Provenance |
| --- | --- | --- | --- | --- |
| the HTML, JavaScript and `_headers` served at `office.buspilot.org` | edge-assets | the build of the pinned commit from `main`; CSP, `nosniff`, referrer policy, permissions policy, `noindex` | that a browser's first `http://` request, before it has seen the HSTS header, is protected (a residual limit of HSTS without preload, §1.10) | *(documented, README "Security headers")*; the first-request clause *(maintainer, 2026-12)* |
| invite QR code and sheet | qr-and-print | the join link with the code in the URL fragment; a ja/en sheet with the code in plain text | that a printed sheet is secret once handed out (revoke or reissue it) | *(documented, README "Configuration", `NUXT_PUBLIC_RIDER_JOIN_URL`; README "Audiences and invite codes")* |
| public stop or route sheet (PDF, PNG) | qr-and-print | the short-code link `…/r/<code>?src=<sheet id>` or `…/s/<code>?src=<sheet id>`, route or stop names, fixed text; never the operator's name in the link | that scan counts per sheet are trustworthy (server `D-SCAN-COUNTS`) | *(documented, `app/utils/printSheet.ts` header: "Never the operator's name, never a readable path")* |
| readable addresses on the page of a public route (copied to the clipboard) | spa | `…/s/<name>/<stop>` or `…/r/<name>/<route>`: the name an owner chose for readable links and the stop's or route's slug; only while the operator has them on | that the name was checked to be the operator's own (server `D-READABLE-NAMES`) | *(documented, `app/components/ReadableLinksCard.vue` header: "Switching on and the name are in the settings")* |
| a new API key (shown once, copied to the clipboard) | spa | the key as the server made it, in the owner's open dialog; other calls and pages only have its first characters | that it is still secret once it has left the dialog: the clipboard, a password manager and the other system are outside Office (`D-API-KEY-IS-CREDENTIAL`) | *(documented, `app/components/ApiKeyDialog.vue` header: "gone when the dialog closes")* |
| phone setup QR for a person's own phone (`buspilot-setup`, v1) | qr-and-print | Supabase URL, publishable key, positions URL, operator ID, operator name (≤ 100), phone kind; no secret | that it is private: it may be printed and pinned in the depot | *(documented, `app/utils/phoneSetup.ts` header)* |
| shared phone setup QR (`buspilot-setup`, v1, with `phoneCode`) | qr-and-print | as above, and a one-time code for one phone | that it may be printed or shared (`D-SHARED-PHONE-CODE-IS-CREDENTIAL`) | *(documented, `app/utils/sharedPhone.ts` header; `app/components/SharedPhoneSetup.vue` header: "The code lives only here")* |
| staff card QR (`buspilot-card`, v1) | qr-and-print | the card's secret, nothing about the person | that a photo or copy of it is harmless (`D-STAFF-CARD-IS-CREDENTIAL`) | *(documented, `app/utils/staffCard.ts` header; `app/components/StaffCardMakeDialog.vue` header: "a card is a key")* |
| bus phone QR (`buspilot-fixed`, v1) | qr-and-print | positions URL, the vehicle's phone ID, vehicle and operator names (≤ 30, ≤ 50) | that it is not a credential (`D-BUS-PHONE-QR-IS-CREDENTIAL`) | *(documented, `app/utils/busPhone.ts` header)* |
| CSV exports (shift log, checklist records) | spa | staff-written names and answers; formula starters prefixed with `'` | that a field is free of text a person typed | *(documented, `app/utils/shiftLog.ts` comment on `csvField`)* |
| requests to Supabase | spa | the user's access token and the publishable key; the arguments the user chose | that Office validated them (`D-CLIENT-CHECKS-ADVISORY`) | *(documented, README "What it does")* |
| requests to the sign-up functions | staff-sign-up | the email address and a Turnstile token; or, with the user's access token, the operator form | that Office checked them, or that the forms were hidden when sign-up is closed (the server checks both, server `P-SIGNUP-GATED`) | *(documented, README "Self-service sign-up")* |
| request to the Engine | engine-status | the access token in the `Authorization` header; the operator ID in the path | — | *(documented, `app/pages/status.vue:49`)* |
| requests to the map hosts | spa | the viewer's IP address, the map area and zoom, the screen language and theme in the style URL | that the hosts do not learn them (`D-MAP-REQUESTS`) | *(documented, README "Configuration", `NUXT_PUBLIC_MAP_STYLE_URL`)* |
| platform logs (Cloudflare, Supabase) | edge-assets | request metadata kept by each platform by its own rules | that Office's code decides them | *(maintainer, 2026-12)* |

## 1.9 Assumptions about dependencies

Runtime dependencies (`package.json` `dependencies`): `nuxt`, `vue`,
`vue-router`, `vuetify` with `vuetify-nuxt-module`, `@nuxtjs/supabase` and
`@supabase/supabase-js`, `@nuxtjs/i18n`, `maplibre-gl`, `uqr` (the QR encoder;
the drawing is Office's own) and `@mdi/font` *(documented, `package.json`;
`app/utils/brandQr.ts` header: "Built on uqr's encoder; the drawing is
ours")*. Versions are ranges in `package.json` and fixed in `pnpm-lock.yaml`.

| Dependency | Relied on for | Violation routes to | Provenance |
| --- | --- | --- | --- |
| Vue (template compiler) | escaping interpolated text and bound attributes | `OUT-OF-MODEL: dependency-contract` | *(documented, `app/components/QrCode.vue` comment on its one `v-html`)* |
| `@supabase/supabase-js`, `@nuxtjs/supabase` | keeping the session, sending the token only to the project URL, sign-out | `OUT-OF-MODEL: dependency-contract` | *(documented, `nuxt.config.ts` `supabase` block)* |
| Supabase Auth | email codes, `shouldCreateUser: false`, its rate limits | `OUT-OF-MODEL: dependency-contract`; the project's Auth settings are in the server model | *(documented, `app/pages/login.vue`)* |
| Cloudflare Workers static assets | serving the files with the `_headers` rules, the SPA fallback, the custom domain | `OUT-OF-MODEL: dependency-contract` | *(documented, `wrangler.jsonc` header)* |
| Cloudflare Workers Builds | building the commit it names with the configured commands and variables | `OUT-OF-MODEL: dependency-contract` | *(documented, README "Deploys")* |
| GitHub Actions | running this repository's check with the read-only token the workflow asks for | `OUT-OF-MODEL: dependency-contract` | *(documented, `.github/workflows/check.yml` header)* |
| MapLibre GL | drawing the style without running code from it; its workers from `blob:` | `OUT-OF-MODEL: dependency-contract` | *(documented, `scripts/write-headers.mjs` comment: "MapLibre runs its workers from blob: URLs")* |
| `uqr` | encoding the string it is given | `OUT-OF-MODEL: dependency-contract` | *(documented, `app/utils/brandQr.ts` header)* |
| the browser | enforcing the CSP, origin isolation of `localStorage` | `OUT-OF-MODEL: dependency-contract` | *(documented, README "Security headers")* |
| the npm registry and pnpm | serving the packages the lockfile names | `OUT-OF-MODEL: dependency-contract` | *(documented, `pnpm-lock.yaml`; `package.json` `packageManager`)* |

Routing rule: a dependency that fails its own documented contract, while
Office uses it as documented, is `OUT-OF-MODEL: dependency-contract` and goes
upstream. Office misusing a dependency (a `v-html` on database text, a token
put in a URL) is in model. Dependabot security updates are enabled for the
repository; there is no Dependabot version-update configuration and no
workflow of the repository's own; GitHub's code scanning default setup runs
on it *(maintainer, 2026-12)*.

## 1.10 Adversary model

The deployment context is the one hosted Buspilot service: one Office build
on one Cloudflare Worker, talking to one Supabase project shared by every
operator *(documented, README "Hosting", "Build variables")*.

| Actor | In scope? | Capabilities held | Capabilities excluded | Goals | Provenance |
| --- | --- | --- | --- | --- | --- |
| **Staff of another operator** (the co-tenant) | yes | a valid staff session; any request Office can send, changed at will in their own browser | a role at the target operator; script in another staff member's browser | read or change another operator's data through Office | *(documented, README "What it does")* |
| **Staff within their own operator** (a driver or editor) | yes, as a limited actor | write text that other staff of the operator see and export (names, checklist answers, posts, live trip titles); open any page by URL | a higher role on the server | run script or a spreadsheet formula in an owner's session or file; see pages their role does not open | *(documented, `app/utils/shiftLog.ts` comment on `csvField`; `app/middleware/access.global.ts` comment)* |
| **Link sender** (phishing) | yes | send a staff member a link to the site with any path | the staff member's mailbox or code | send the staff member to another site after sign-in (also through a `next` parameter of their own, which `signInTarget` checks); open a page with chosen parameters | *(documented, `app/utils/signInTarget.ts` comment on `signInTarget`)* |
| **Visitor without a session** | yes | load the static files; request sign-in codes for any address; while sign-up is open (the server decides), create an account for any address, which sends no email | a valid code; the mailbox of the address | learn whether an address is staff or has an account; flood a staff address with sign-in emails (bounded by Supabase Auth's limits, server model); make many accounts (server `P-SIGNUP-GATED`) | *(documented, `app/pages/login.vue` comment: "Do not tell whether an account exists"; README "Self-service sign-up")* |
| **Signed-in user without a role** | yes | while sign-up is open, register an operator and become its owner; send the function any value | a role at an existing operator; a second operator (server `P-SIGNUP-GATED`) | make many operators; reach another operator's data | *(documented, README "Self-service sign-up")* |
| **Holder of a QR code** (a pinned setup code, a public sheet, an invite sheet, a bus phone's code) | yes | read the payload | anything the payload does not carry | track a bus, join an audience, learn more about the operator | *(documented, `app/utils/phoneSetup.ts` and `app/utils/busPhone.ts` headers)* |
| **Network attacker between a browser and Cloudflare** | no — the site is HTTPS-only: for `http://` the edge answers only with a redirect, and browsers that have seen HSTS send no plain HTTP while the one-month `max-age` lasts; a first plain-HTTP request before HSTS is a residual limit of HSTS without preload (preload, which needs `includeSubDomains` and a `max-age` of at least one year, is the operator's choice), out of scope by maintainer ruling, so a report that needs it closes as `OUT-OF-MODEL: adversary-not-in-scope` | read and change plain-HTTP traffic, which carries only the redirect | breaking TLS; rewriting a browser's first plain-HTTP request before it has seen HSTS | serve changed script to a staff member | *(maintainer, 2026-12)* |
| **Holder of a staff member's mailbox** | no — owns that account's sign-in | receive the sign-in codes | — | — | *(maintainer, 2026-12)* |
| **Script running in the Office origin** (an injected script, a malicious extension) | no — has already won the session (`D-SESSION-IN-BROWSER`); Office's job is to keep such script out (`P-CSP-SCRIPTS`, `P-NO-RAW-HTML`) | read `localStorage`, call the API as the user | — | — | *(documented, `nuxt.config.ts` comment on the session)* |
| **Collaborator with write access who pushes a branch** | no — trusted; a branch gets this repository's check, no preview | run the check | changing production without `main` and the pin | — | *(documented, README "Hosting")* |
| **Contributor without write access** (a pull request from a fork) | no — the fork's code runs only in this repository's check, with a read-only token and no secrets; no deployment builds it | open a pull request; run code in the check | merging; the pin; build settings | run code in a deployment's build | *(documented, `.github/workflows/check.yml` header; README "Hosting")* |
| **Operator of the deployment: merge rights on `main`, the hosting repository and its pin, the Cloudflare account and its build settings, the Supabase project** | no — has already won; the maintainer's GitHub and Cloudflare accounts use two-factor sign-in, which the GitHub organisation does not require *(maintainer, 2026-12)* | everything | — | — | *(documented, README "Hosting")* |
| **Cloudflare, Supabase, the npm registry, the map style and tile hosts** | no — trusted platforms | — | — | — | *(documented, README "Hosting", "Configuration")* |

## 1.11 Security properties the project provides

Each property states its conditions, violation symptom, tier, provenance and
what voids it. The tier says whether a violation is a vulnerability
(security-critical) or a bug (correctness-only). Symptoms outside the
plugin's closed set use an `x-` value.

- **`P-SESSION-OWN-RIGHTS`** — every request Office sends to Supabase carries only the publishable key and the signed-in staff member's own session, so Office can never read or change more than the server allows that user; Office holds no secret or service-role key, makes no account itself (`shouldCreateUser: false`; accounts and new operators come only from the server's `sign-up-account`, `create-operator`, `invite-staff` and `add-driver` functions), and adds staff only through the `invite-staff` and `add-driver` Edge Functions; a new operator is opened only once the reloaded memberships hold it. Multi-row changes are single server calls (`save_live_trip`, `save_pattern_stops`, `revoke_invite_code`), never a sequence of client writes. Symptom: `integrity-bypass`, `info-leak`. Tier: security-critical. *(documented, `nuxt.config.ts` header: "every request to Supabase runs with the signed-in staff member's own session"; README "A local staff account": "the console never creates accounts"; README "Build variables")*. Voided by: a build whose `SUPABASE_KEY` is a secret or service-role key (§1.6, unsupported; nothing in the build refuses it, only the setup QR does). Search: `grep -rn "service_role\|sb_secret\|SECRET" app nuxt.config.ts` — only `isSecretKey` (`app/utils/phoneSetup.ts:51`) and its refusal (`app/utils/phoneSetup.ts:76`).
- **`P-NO-RAW-HTML`** — text that people wrote (staff names, route and stop names, posts, checklist answers, the operator's name and settings, link URLs) and values from the Engine are rendered only through Vue's escaped text and attribute bindings, never as markup; the one `v-html` renders the QR code SVG that Office builds itself from its own encoder output; links that staff enter are shown as text, not as clickable `href`s. Symptom: `x-script-injection`. Tier: security-critical. *(documented, `app/components/QrCode.vue` comment: "SVG generated locally from our own string")*. That link URLs stay plain text is the code's behaviour (`app/pages/news.vue:270`) rather than a stated rule *(maintainer, 2026-12)*. Voided by: nothing a user can switch. Search: `grep -rn 'v-html\|innerHTML\|insertAdjacentHTML' app` — one `v-html` at `app/components/QrCode.vue:10`, and `innerHTML` only in `nuxt.config.ts` for the build-time theme script.
- **`P-POST-AS-READ`** — Office saves and publishes a post only in the version the person had open (text, target, end, push): the save asks for the `updated_at` that was read, and `publish_post_now(post, updated_at)` checks it once more in the transaction that publishes. When the post was changed meanwhile, by a person or with an API key, nothing is saved or published, and the form shows the new version before the person can decide again. This is the part that the server's model hands on to Office (`API-NOTICE-OWN` there, in its list of requirements). Symptom: `integrity-bypass`. Tier: security-critical. *(documented, `app/components/PostDialog.vue` header: "A post is saved and published only as it was read")*. Voided by: a change after the release, by a key that may publish (see the server's property `P-API-NOTICE-OWN`).
- **`P-CSV-DEFUSED`** — every CSV export quotes fields that need it and prefixes a string field that begins with `=`, `+`, `-`, `@`, a tab or a carriage return with `'`, so a name or note a staff member typed is not run as a formula when an owner opens the file in a spreadsheet. Symptom: `x-formula-injection`. Tier: security-critical. *(documented, `app/utils/shiftLog.ts` comment on `csvField`: "defuses values a spreadsheet would run as a formula … since names and notes are typed by staff")*. Voided by: a spreadsheet that runs formulas starting with other characters. Search: `grep -rn "text/csv" app` — one download, in `app/pages/shifts.vue`, whose two exports (`shiftsCsv`, `recordsCsv`) end in `toCsv` (`app/utils/shiftLog.ts:381`, `app/utils/shiftLog.ts:431`), which runs every field through `csvField` (`app/utils/shiftLog.ts:312`).
- **`P-CSP-SCRIPTS`** — every response of the production Worker, including the SPA fallback for unknown paths, carries a Content Security Policy that allows scripts only from the site itself and the build's own inline scripts by their SHA-256 hashes (plus Cloudflare Turnstile's origin, the host of this site, when the build has a Turnstile site key), network requests only to the site, the Supabase project, the map hosts the build found (plus the known hosts of the default style) and the Engine, images only from the site, `data:`, `blob:`, the Supabase project and the map hosts, no plugins (`object-src 'none'`), no framing (`frame-ancestors 'none'`), no frames except Turnstile's (`frame-src`), and `base-uri` and `form-action` limited to the site; plus `nosniff`, a referrer policy, a permissions policy that turns off camera, microphone and geolocation, and `noindex`. The build fails rather than ship a policy that does not match it. Symptom: `x-script-injection`. Tier: security-critical *(maintainer, 2026-12)*. *(documented, `scripts/write-headers.mjs` header; README "Security headers")*. Voided by: a deployment built with `pnpm build` instead of `pnpm generate` (§1.6), Cloudflare rules that change or drop the headers; inline styles stay allowed (`D-STYLE-INLINE`). Search: the policy is assembled at `scripts/write-headers.mjs:116`; `curl -sI https://office.buspilot.org/routes` shows it on an SPA route.
- **`P-REDIRECT-SAME-SITE`** — after sign-in Office sends the user only to a path on this site: the `next` parameter is used when it begins with `/` and the browser's URL parser reads it as a path of this site, and `/` otherwise, so a link cannot send a staff member to another site after they signed in. Symptom: `x-open-redirect`. Tier: security-critical. *(documented, `app/utils/signInTarget.ts` comment on `signInTarget`: "only a page of this site counts")*. Voided by: nothing a user can switch. Search: `grep -n "signInTarget" app/pages/login.vue` — the one use at `app/pages/login.vue:19`.
- **`P-NO-ACCOUNT-HINT-IN-UI`** — the sign-in page shows the same next step for every address, whether or not it belongs to an account, except when Supabase Auth says the rate limit is reached or refuses the captcha token (it checks the captcha before it looks up the address, so neither depends on the address); a wrong code shows one message. The "Create an account" step shows the same "account ready" note for every address, since `sign-up-account` answers `ok` either way (server `P-SIGNUP-NO-ACCOUNT-ORACLE`); its other messages come from that function's errors. Symptom: `info-leak`. Tier: correctness-only. *(documented, `app/utils/signUp.ts` comment on `accountOutcome`; `app/pages/login.vue` comment: "Do not tell whether an account exists: the same message either way, except for rate limits and the captcha")*. Voided by: Supabase Auth's own answers, which a visitor can read without Office (`D-AUTH-API-ACCOUNT-HINT`).
- **`P-SIGNUP-FORMS-FAIL-CLOSED`** — the "Create an account" step and the operator form appear only while the server's `signup_open()` answers `true`; an error or any other answer hides them. The operator form is shown only when `is_support_account` answers `false`, so a failed check never shows it to a support account, and the first steps only to owners. These are for the user: the functions check sign-up, the captcha and who may register again (server `P-SIGNUP-GATED`). Symptom: `wrong-output`. Tier: correctness-only. *(documented, `app/pages/login.vue` comment: "Sign-up is offered only while it is open; any error hides it"; `app/pages/no-access.vue` comment: "While self-service sign-up is open (office#126), anyone else may register their operator here")*. Voided by: nothing a user can switch; the server's checks stand either way (`app/pages/no-access.vue` comment: "a failed support check never shows the form"). Search: `grep -n "signup_open" app/pages/login.vue app/pages/no-access.vue` — `app/pages/login.vue:108`, `app/pages/no-access.vue:18`.
- **`P-TOKEN-ONLY-TO-BUILD-ORIGINS`** — the staff member's access token goes only to the Supabase project and the Engine origin that the build embedded, and only in the `Authorization` header, never in a URL, a log or a QR code. Symptom: `info-leak`. Tier: security-critical. *(documented, `app/pages/status.vue:49`; server model `R-CLIENT-TOKENS`: "never in the URL")*; "never in a QR code or log" *(maintainer, 2026-12)*. Voided by: build variables that name another host (trusted, `R-BUILD-VARIABLES`). Search: `grep -rn "access_token" app --exclude-dir=types` — one use, the Status page header (`app/pages/status.vue:49`).
- **`P-SETUP-QR-NO-SECRET`** — the operator's phone setup QR code, for people's own phones, holds only the Supabase URL, the publishable key, the positions URL, the operator's ID and name and the phone kind; Office refuses to draw it when the key is a secret key or a service-role JWT, when a URL is not HTTPS (other than `http` on this computer), or when no positions URL is set. A phone set up with it still needs a staff sign-in to send positions. Symptom: `info-leak`. Tier: security-critical. *(documented, `app/utils/phoneSetup.ts` header: "holds no secrets (publishable key only) and can be printed and pinned in the depot", and "Staff sign in on the phone afterwards")*. Voided by: nothing a user can switch. Search: `grep -n "isSecretKey" app/utils/phoneSetup.ts` — the refusal at `app/utils/phoneSetup.ts:76`.
- **`P-PUBLIC-SHEET-ONLY-SHORT-LINK`** — a printed sheet for a public stop or route encodes only the short-code link with its sheet ID (`…/r/<code>?src=<id>` or `…/s/<code>?src=<id>`), never the operator's name or a readable path; a new code retires the old sheets. Symptom: `info-leak`. Tier: security-critical. *(documented, `app/utils/printSheet.ts` header: "The QR code holds only the short-code link … Never the operator's name, never a readable path"; README "Routes and stops": "For a public route: printable QR sheets")*. Office offers a sheet only for a public route, or for a stop while a public route serves it (`app/components/PublicQrCard.vue` comment: "a stop's code still works while another public route serves the stop") *(maintainer, 2026-12)*. Voided by: staff who make a route public (server `D-SCHOOL-PUBLIC-BY-CHOICE`). Search: `grep -n "sheetUrl" app/utils/printSheet.ts` — the link at `app/utils/printSheet.ts:60`.
- **`P-INVITE-CODE-IN-FRAGMENT`** — the invite QR code puts the code in the URL fragment of the join link (by default `https://buspilot.org/join#code=…`), so opening it sends the code to no server; Office shows a new code once, as the server returns it. Symptom: `info-leak`. Tier: security-critical. *(documented, README "Configuration", `NUXT_PUBLIC_RIDER_JOIN_URL`: "the code sits in the fragment, so it does not reach server logs"; `nuxt.config.ts` comment on `riderJoinUrl`)*. Voided by: a join URL template without `#` (§1.6).
- **`P-PROD-FROM-PINNED-MAIN`** — `office.buspilot.org` serves a build of a commit from `main` that the hosting repository pins; this repository's branches are never built for it and get no preview; production is not also served on `workers.dev`. Symptom: `wrong-output`. Tier: correctness-only. *(documented, README "Hosting": "It is built from a separate repository that uses Office as a Nuxt layer, adds the hosted service's screens (plans and billing), and pins an Office commit from `main`"; `wrangler.jsonc` `workers_dev`)*. Voided by: a pin to a commit not on `main`, a deploy run by hand with `wrangler deploy`, a change to the Worker's build settings.

### Worked routing examples

Exported from the synthesized backtest and de-identified. Every closing row
carries its status; `VALID` takes none.

| Reported | Sink | Attacker needs | Symptom | Routes to | Licensed by |
| --- | --- | --- | --- | --- | --- |
| A driver names themselves `=HYPERLINK(…)` and the owner's shift log export runs it | CSV export, `csvField` | a driver account | `x-formula-injection` | `VALID` | `P-CSV-DEFUSED` |
| A driver opens `/settings` by typing the URL after editing the role in their browser | route middleware | a driver account | `integrity-bypass` | `BY-DESIGN: property-disclaimed` **(closed)** | `D-UI-NOT-A-CONTROL`, a stated limit (`app/middleware/access.global.ts`) |
| The Supabase key in Office's JavaScript is public | the built files | nothing | `info-leak` | `KNOWN-NON-FINDING` **(closed)** | `KNF-PUBLISHABLE-KEY` |
| The phone setup QR pinned in the depot lets anyone see the operator's ID | phone setup QR | a photo of the code | `info-leak` | `BY-DESIGN: property-disclaimed` **(closed)** | `D-SETUP-QR-SHAREABLE`, a stated limit (`app/utils/phoneSetup.ts`) |

## 1.12 Security properties the project does *not* provide

Each disclaimer names its boundary, its tier (the worst impact of a report it
would close) and the basis it rests on: a stated limit, or the absence of a
statement. A disclaimer on absence never closes a security-critical report.

| ID | The project does not provide | Conditions / boundary | Tier | False friend? | Provenance |
| --- | --- | --- | --- | --- | --- |
| `D-UI-NOT-A-CONTROL` | access control in the console: which pages, buttons and fields a role sees is for the user only (also which sign-up forms show); anyone can change their own browser and call the API directly | `spa`, `staff-sign-in`, `staff-sign-up`; what the server allows is the boundary (server `P-TENANT-RLS`). Basis: stated | security-critical | yes: a hidden button looks like a refused action | *(documented, `app/middleware/access.global.ts` comment: "RLS enforces the same rules on the data; this only keeps the navigation honest"; README "What it does")* |
| `D-CLIENT-CHECKS-ADVISORY` | validation of what is sent: form checks (lengths, times, URLs, file type and size, image bytes) help the user; the server and Storage decide | `spa`, `qr-and-print`, `staff-sign-up`. Basis: stated | security-critical | yes | *(documented, `app/components/BrandingImageUpload.vue` header: "checked here before the upload and again by Storage")* |
| `D-SESSION-IN-BROWSER` | protection of the session from script in the Office origin: access and refresh tokens are in `localStorage`, readable by any script the page runs | `staff-sign-in`; `P-CSP-SCRIPTS` and `P-NO-RAW-HTML` keep foreign script out. Basis: stated | security-critical | no | *(documented, `nuxt.config.ts` comment: "Static SPA: the session lives in the browser only")* |
| `D-TOKEN-AFTER-SIGN-OUT` | revocation of a copied access token: sign-out ends the person's sessions on all devices, and an access token copied before keeps working until it expires, against the Data API and the Engine alike | `staff-sign-in`; the server's `supabase/config.toml`, which the Supabase GitHub integration applies to the hosted project (server `P-MIGRATIONS-FROM-MAIN`), sets one-hour access tokens and refresh-token rotation. Basis: a maintainer ruling: a stated limit | security-critical | no | *(maintainer, 2026-12)* |
| `D-SINGLE-FACTOR-SIGN-IN` | a second factor: whoever reads a staff member's mailbox can sign in as them; a passkey (buspilot-org/office#12) is a choice next to the emailed code, not a replacement; adding one asks for no new code, so an unlocked, signed-in computer is enough | `staff-sign-in`. Basis: a maintainer ruling: a stated limit | security-critical | no | *(maintainer, 2026-12)* |
| `D-AUTH-API-ACCOUNT-HINT` | hiding from Supabase Auth's own API whether an address has an account: a visitor can ask Auth directly, without Office | `staff-sign-in`; Supabase Auth's behaviour. Basis: a maintainer ruling: a stated limit | correctness-only | no | *(maintainer, 2026-12)* |
| `D-BUS-PHONE-QR-IS-CREDENTIAL` | a bus phone QR code that is safe to share: it holds the vehicle's phone ID, the credential for that bus's positions; owners and editors can show it, "replace code" makes a new ID and the old phone stops | `qr-and-print`; server `D-POSITION-ID-IS-CREDENTIAL`. Basis: stated | security-critical | yes: it looks like a setup code and is a credential | *(documented, `app/utils/busPhone.ts` header: "holds the vehicle's phone ID, which is the credential for that bus's location: only owners and editors see it")* |
| `D-API-KEY-IS-CREDENTIAL` | an API key that is safe to share: whoever has it can use the public API with that key's rights and routes until it ends, with "publish notices" also write to riders. Office shows it only to owners, once, keeps it only in the open dialog (never in storage, a URL, a form field or a message) and asks before closing when it was not copied; "Replace" with "End it at once" and "End" are the answers to a leak | `spa`; server `P-API-KEY-HASH-ONLY`, `D-API-KEY-BEARER`. Basis: stated | security-critical | yes: it is shown like a reference number and is a credential | *(documented, `i18n/locales/en.json` `apiKeys.secret`; `app/components/ApiKeyDialog.vue` header)* |
| `D-BUS-SCREEN-CODE-IS-CREDENTIAL` | a bus screen code that is safe to share: whoever enters it first, within its 30 minutes, connects a screen to that bus, and the screen connected before stops working. Office shows the code only to owners and editors, keeps it only in the open dialog (never in storage, a URL or a QR code) and says to keep it private; "Disconnect screen" signs the screen out at once, but the bus's open shift stays and keeps the screen's device ID, so a stolen screen can still send positions until that shift ends (server `D-BUS-SCREEN-REVOKE-KEEPS-SHIFT`) | `spa`; server `P-BUS-SCREEN-CODE`. Basis: stated | security-critical | yes: it looks like a short setup code and is a credential | *(documented, `i18n/locales/en.json` `busScreen.keepPrivate`: "Anyone with this code can connect a screen to this bus."; `app/components/BusScreenDialog.vue` header)* |
| `D-BUS-SCREEN-WHO-TAPPED` | who used a bus screen: on a bus screen the crew pick their name without a PIN (server `D-BUS-SCREEN-PICK-NOT-AUTHENTICATED`); the shift log page marks a shift started on a bus screen, but the CSV export and the checklist records do not (buspilot-org/office#134) | `spa`. Basis: stated | security-critical | yes: a checklist record from a bus screen looks as if the named person answered it | *(documented, buspilot-org/server README "Bus screens"; `app/pages/shifts.vue:317`)* |
| `D-SHARED-PHONE-CODE-IS-CREDENTIAL` | a shared phone's setup QR that is safe to share: whoever uses its one-time code first, within its 30 minutes, registers their phone as that shared phone. A registered phone opens nothing by itself. Office shows the code only to owners and editors, keeps it only in the open dialog (never in storage or a URL), says not to print or share it, and lists the phone so that it can be removed; closing the dialog does not cancel an unused code | `qr-and-print`; server#390. Basis: stated | security-critical | yes: it looks like the operator's setup code, which may be pinned up | *(documented, `i18n/locales/en.json` `sharedPhones.keepPrivate`: "This code is only for this phone."; `app/components/SharedPhoneSetup.vue` header)* |
| `D-STAFF-CARD-IS-CREDENTIAL` | a staff card, or its start code, that is safe to share: the printed QR code holds the card's secret, and until the driver has chosen a PIN, whoever has both the card and the start code can choose the PIN and sign in as that driver on one of the operator's shared phones. Office shows them only to owners and editors, keeps them only in the open dialog (never in storage or a URL), never puts the start code on the card, offers printing but no download, and says to pass the start code on in person or by calling the driver back. What the browser's print window, the computer and the printer keep of a printed sheet (a saved PDF, a print queue) is outside Office; a new card stops the one before, and an owner or editor can cancel one | `qr-and-print`; server#391. Basis: stated | security-critical | yes: it looks like a name badge | *(documented, `i18n/locales/en.json` `staffCards.noPdf`: "A card is like a key."; `app/components/StaffCardMakeDialog.vue` header)* |
| `D-SETUP-QR-SHAREABLE` | secrecy of the phone setup QR for people's own phones: it may be printed and pinned; whoever reads it learns the Supabase URL and publishable key, the positions URL, the operator's ID and name | `qr-and-print`; it lets nobody send positions without a staff sign-in. Basis: stated | correctness-only | no | *(documented, `app/utils/phoneSetup.ts` header: "can be printed and pinned in the depot")* |
| `D-MAP-REQUESTS` | keeping the map hosts from learning where staff look: loading a map sends the viewer's IP address, the map area and the screen language and theme to the style host and the tile hosts it names | `spa`; the CSP limits the hosts to those the build found, plus the known hosts of the default style. Basis: a maintainer ruling: a stated limit | correctness-only | no | *(maintainer, 2026-12)* |
| `D-STYLE-INLINE` | a CSP without `'unsafe-inline'` for styles: Vuetify sets its theme with a `<style>` element and style attributes | `edge-assets`. Basis: stated | correctness-only | no | *(documented, `scripts/write-headers.mjs` header: "Inline styles stay allowed")* |
| `D-CSP-FIXED-AT-BUILD` | a policy that follows the map style: a new tile host behind the style, unless it is one of the known hosts, is blocked until Office is built again; an old chunk is answered with `index.html` after a newer deploy | `edge-assets`, `build-deploy`. Basis: stated | correctness-only | no | *(documented, README "Security headers": "When the style moves to a tile host that is not in DEFAULT_STYLE_ORIGINS, Office needs a new build")* |
| `D-PREVIEWS-PUBLIC` | private previews, in a deployment that has them (the README's setup, which the hosted deployment uses; this repository has none): every branch's version gets a public `workers.dev` URL built with the production variables, so it talks to the production Supabase project with whatever code the branch holds | `edge-assets`, `build-deploy`; a staff member must sign in on the preview's own origin, and whoever does hands that session to the branch's code (`R-PREVIEW-ACCESS`). Basis: stated | security-critical | no | *(documented, README "Build variables": "preview URLs are public; put them behind Cloudflare Access if that matters")* |
| `D-PIN-IS-DEPLOY` | a gate between `main` and production other than the pin: whatever is on `main` reaches `office.buspilot.org` when the operator moves the hosting repository's pin to it, and dependencies' allowed build scripts (`esbuild`, `workerd`, per `pnpm-workspace.yaml` `allowBuilds`) run in the build. `main` has no branch protection or ruleset, so this repository's check runs on pull requests but no merge waits for it; that is read from GitHub's settings (2026-12-10), not stated | `build-deploy`. Basis: a maintainer ruling: a stated limit | security-critical | no | *(maintainer, 2026-12)*; the pin *(documented, README "Hosting")* |
| `D-EXPORTED-FILES` | protection of files and paper once made: shift-log and checklist CSVs (names, alcohol-check results), invite sheets, bus phone codes and a checklist photo that someone saves from the page are as sensitive as their content after the browser saves or prints them | `spa`, `qr-and-print`. Basis: a maintainer ruling: a stated limit | security-critical | no | *(maintainer, 2026-12)* |

Well-known attack classes the project leaves to others: denial of service
(Cloudflare and Supabase), credential stuffing against Supabase Auth (its
limits), and everything that needs a role on the server (the server model).

## 1.13 Downstream responsibilities

What the operator of a deployment (today the Buspilot team; a self-hoster
alike) must do for §1.5–§1.11 to hold.

- **`R-BUILD-WITH-GENERATE`** — deploy only the output of `pnpm generate`,
  which writes `_headers`; after a change to hosting, check that
  `curl -I https://<the deployment's host>/routes` shows the
  `content-security-policy` header *(documented, README "Scripts"; "After the
  first deploy")*.
- **`R-BUILD-VARIABLES`** — set `SUPABASE_URL` and the publishable
  `SUPABASE_KEY` of the hosted project as build variables, never a secret key;
  set `NUXT_PUBLIC_POSITIONS_URL` and `NUXT_PUBLIC_ENGINE_URL` to the Engine's
  HTTPS URLs *(documented, README "Build variables", "Configuration")*.
- **`R-MAIN-IS-PRODUCTION`** — treat a push to `main` as what the next pin
  deploys to every staff browser, and moving the pin (or, for a self-hosted
  copy, a push to its production branch) as the deployment; who may push to
  `main`, move the pin and change the Worker's build settings is operator
  configuration *(documented, README "Hosting", "Deploys")*.
- **`R-HTTPS-ONLY`** — keep the site HTTPS-only at the edge (redirect `http`
  to `https`, HSTS); the HSTS `max-age` is deliberately short (one month) and
  may be raised *(maintainer, 2026-12)*.
- **`R-PREVIEW-ACCESS`** — in a deployment with previews, put preview URLs
  behind Cloudflare Access when a branch must not be public *(documented, README "Build variables")*.
- **`R-REBUILD-ON-STYLE-HOST`** — build Office again when the map style
  moves to a tile host that is not one of the known hosts *(documented, README "Security headers")*.
- **`R-BUS-PHONE-QR`** — treat a bus phone's QR code as the bus's
  credential: show it only to the person setting up that phone, and use
  "replace code" when it leaked *(documented, `app/utils/busPhone.ts`
  header; server model `R-DEVICE-ID-SECRET`)*.
- **`R-BUS-SCREEN-CODE`** — show a bus screen code only on the screen it is
  for, and disconnect a screen that is lost, stolen or no longer in the bus;
  then end the bus's open shift on the Shifts page too *(documented, `i18n/locales/en.json` `busScreen.keepPrivate`; server
  model `R-BUS-SCREEN-CODE`)*.
- **`R-VISIBILITY-CHOICE`** — set `public` only on routes whose stops may be
  public; a public route's printed sheet shows it to anyone *(documented,
  server model `R-VISIBILITY-CHOICE`; `i18n/locales/en.json`
  `visibilityHint.public`: "Anyone with the link sees the map, stops and bus
  position.")*.
- **`R-EXPORTED-FILES`** — keep exported shift logs and checklist records,
  and printed invite and bus phone codes, as the operator keeps other staff
  records; delete them when no longer needed *(maintainer, 2026-12)*.
- **`R-SIGNUP-SETUP`** — deploy Office with the Turnstile site key before
  turning sign-up on in the server's `signup_setting`, and give the sign-up
  functions the same widget's secret; without it both forms answer "not set
  up" *(documented, README "Self-service sign-up"; server model
  `R-SIGNUP-SETUP`)*.
- **`R-STAFF-MAILBOXES`** — give staff roles only to addresses whose mailbox
  the person alone reads, and remove the role when someone leaves *(maintainer,
  2026-12)*.

## 1.14 Known misuse patterns

- **Building with `pnpm build`** or deploying the files another way without
  `_headers`: the console then has no CSP (`R-BUILD-WITH-GENERATE`).
- **A secret key in `SUPABASE_KEY`**: it would be embedded in the public
  files and every visitor could bypass row-level security
  (`P-SESSION-OWN-RIGHTS`).
- **Sharing a bus phone's QR code** in a chat or a photo: whoever holds it
  can send positions for that bus (`D-BUS-PHONE-QR-IS-CREDENTIAL`).
- **Sending a photo of a bus screen code** or putting it up: whoever uses
  it first gets the bus's screen and the one in the bus stops working
  (`D-BUS-SCREEN-CODE-IS-CREDENTIAL`).
- **Sending an API key by email or chat**, or keeping it in a shared file:
  whoever reads it can use the API as that system
  (`D-API-KEY-IS-CREDENTIAL`).
- **Making a school route public** to print a sheet for it: its stops,
  timetable and live positions become readable by anyone
  (`R-VISIBILITY-CHOICE`).
- **Opening an exported CSV with formula evaluation of quoted values
  forced on**: the defusing then does not help (`P-CSV-DEFUSED`).
- **Signing in to a preview URL with a production staff account** for a
  branch nobody reviewed: the branch's code runs with that session
  (`D-PREVIEWS-PUBLIC`).

## 1.15 Known non-findings (recurring false positives)

Every entry is discharged by a claim in this document, matched on the
behaviour of the code, scoped to named components, and carries its own
provenance.

| ID | Components | Symptom / attack class | What gets reported | Conditions for an exact match | Discharged by | Provenance |
| --- | --- | --- | --- | --- | --- | --- |
| `KNF-PUBLISHABLE-KEY` | spa | `info-leak` | the Supabase URL and key are in the JavaScript (for the setup QR code see `D-SETUP-QR-SHAREABLE`) | the key is the project's publishable key and the report shows no read or write beyond what the server allows that key | `P-SESSION-OWN-RIGHTS` | *(documented, README "Build variables": "Both are public by design; row-level security protects the data")* |
| `KNF-ROLE-HIDDEN-NOT-ENFORCED` | spa | `integrity-bypass` | a lower role can open an owner's page or see a hidden button by changing the browser | the server refuses the change or the read for that role | `D-UI-NOT-A-CONTROL`, `P-SESSION-OWN-RIGHTS` | *(documented, `app/middleware/access.global.ts` comment)* |
| `KNF-BUILD-SCRIPT-TAG-FILTER` | build-deploy | `x-script-injection` | a static analyzer flags the `<script>` regular expression in `scripts/write-headers.mjs` as an incomplete HTML filter | the expression reads the build's own output at build time to hash inline scripts; it sanitizes nothing and no user input reaches it | `P-CSP-SCRIPTS` | *(documented, `scripts/write-headers.mjs` comment: "Inline scripts that CSP checks: no src attribute")* |
| `KNF-QR-V-HTML` | qr-and-print | `x-script-injection` | `v-html` in `QrCode.vue` | the bound value is the SVG string Office builds from the QR encoder's modules, not text from the database | `P-NO-RAW-HTML` | *(documented, `app/components/QrCode.vue` comment)* |

## 1.16 Conditions that would change this model

Revise the model when any of these happens:

- Server code in Office: a Worker script, server rendering, an API route,
  or cookies for the session.
- A change to sign-in: passkeys (buspilot-org/office#12), password sign-in, a
  second factor, another identity provider.
- A change to sign-up: a new field or step, a sign-up form outside `/login`
  and `/no-access`, a form shown without asking `signup_open()`, sign-up
  answers that differ by address, or support accounts that may register.
- A new outbound integration: machine translation of posts, analytics, error
  reporting, a third-party script or font host.
- A new export or import: GTFS feeds (buspilot-org/office#32), GeoJSON or GPX
  tracks (buspilot-org/office#34), any file that Office reads.
- A new QR payload or a new field in one; a change to the invite join link.
- A change to bus screens: a QR code or link for the bus screen code, codes
  that support staff may make, a PIN or another check of the person who taps.
- Rendering staff text as markup (Markdown in posts, clickable links).
- A change to the release path: branch protection, a workflow, another
  hosting platform, a second production deployment, Cloudflare Access on the
  site.
- A change to the CSP or the headers, or to the zone's HTTPS settings (the
  redirect, HSTS and its `max-age`, `includeSubDomains` or preload).
- A change in the server model that moves a check between the server and
  Office.
- The first release tag (bind the model to it).
- A report that cannot be routed to exactly one §1.17 disposition.

## 1.17 Triage dispositions

| Disposition | Meaning | Licensed by |
| --- | --- | --- |
| `VALID` | Violates a claimed property, via an in-scope adversary and input. | §1.11, §1.7, §1.10 |
| `VALID-HARDENING` | No §1.11 property violated, but the console makes a §1.14 misuse easy enough to harden. Private; maintainer discretion; usually no CVE. | §1.14 |
| `OUT-OF-MODEL: trusted-input` | Requires attacker control of an input marked trusted. | §1.7 |
| `OUT-OF-MODEL: adversary-not-in-scope` | Requires an excluded attacker capability. | §1.10 |
| `OUT-OF-MODEL: unsupported-component` | Lands in out-of-scope code, including the server (triage it against the server model). | §1.3 |
| `OUT-OF-MODEL: non-default-build` | Requires a §1.6 configuration marked dev-only or unsupported. Non-default alone is not enough. | §1.6 |
| `OUT-OF-MODEL: dependency-contract` | Root cause is a dependency failing its own contract; Office's use is conformant. Forward upstream. | §1.9 |
| `BY-DESIGN: property-disclaimed` | Concerns a property explicitly not provided. | §1.12 |
| `KNOWN-NON-FINDING` | Matches a documented recurring false positive. | §1.15 |
| `MODEL-GAP` | Fits none of the above. | triggers §1.16 |

Precedence (first matching rule wins):

1. An exact §1.15 pattern → `KNOWN-NON-FINDING`.
2. Unsupported component → `OUT-OF-MODEL: unsupported-component`.
3. Unsupported configuration → `OUT-OF-MODEL: non-default-build`.
4. Conformant use of a dependency that violated its own contract →
   `OUT-OF-MODEL: dependency-contract`.
5. Required control of a trusted input → `OUT-OF-MODEL: trusted-input`.
6. Required excluded attacker capability →
   `OUT-OF-MODEL: adversary-not-in-scope`.
7. Explicitly disclaimed property → `BY-DESIGN: property-disclaimed`.
8. Violated claimed property → `VALID`; otherwise an easy-to-prevent §1.14
   misuse may be `VALID-HARDENING`.
9. No unique supported conclusion → `MODEL-GAP`.

Closure constraint, all statuses: a disposition that closes a report against
the reporter (`OUT-OF-MODEL: *`, `BY-DESIGN: *`, `KNOWN-NON-FINDING`) must be
licensed by a **documented** or **maintainer** claim. An **inferred** claim
only escalates, under every policy. Under `strict` (this model) an
**assumption** also only escalates. Under `relaxed` an **assumption** may
license a provisional close for `trusted-input`, `adversary-not-in-scope`,
`unsupported-component`, `non-default-build` or a non-security-critical
`property-disclaimed`, never `KNOWN-NON-FINDING`, a security-critical
`property-disclaimed` or `dependency-contract`. A disclaimer that rests on the
absence of a statement never closes a security-critical report. `VALID` and
`MODEL-GAP` fail safe under every policy. An accepted model has zero
**inferred** and zero **assumption** claims.

Every closing disposition carries a status: `closed` (licensed by a
**documented** or **maintainer** claim), `provisional` (a `relaxed`-policy
**assumption** close; cite the `QN`, keep the §1.18 item open, re-open on
challenge) or `escalated` (the route is right but its claim cannot close yet;
hand to the maintainer with the intended disposition and the blocking `QN`).
Report both, as `DISPOSITION (status)`. An escalated finding is not a
`MODEL-GAP`.

## 1.18 Open questions for the maintainers

Not applicable — the maintainer answered wave 1 (Q1–Q7) on 2026-12-02, accepting every proposed answer; the claims they ratified carry *(maintainer, 2026-12)*, the questions and their answers are recorded in `docs/threat-model-pilot-notes.md`, and the questions were retired as the procedure requires.

## 1.19 Machine-readable companions

`threat-model.yaml` (schema `threat-model-sidecar/v2`) and
`threat-model.json` (the plugin's `schema.json`, `spec_version` 1) sit
beside this file at the repository root. Authority order: prose > yaml >
json. The YAML records the SHA-256 of the exact prose bytes it was derived
from; the JSON is a lossy export bound only by commit and date and is never
a triage input. Regenerate both whenever this file changes. The JSON is
completed by hand after export: the plugin's exporter takes the first
paragraph of §1.2 as `description`, cannot read §1.4's tags for
`trust_boundaries`, folds **maintainer** into **documented**, has no
`dependency-contract` disposition, and folds **assumption** claims into
**inferred**; the prose and the YAML carry all ten dispositions and every
tag kind.

## Appendix: prior security-policy back-map

Not applicable — the repository had no `SECURITY.md` and no document titled threat model at the bound commit; the change that adds this model adds a `SECURITY.md` derived from it; the statements mined for this model come from the README, `wrangler.jsonc` and `nuxt.config.ts` comments, the build scripts' headers and source-file header comments, each cited inline, and from the sibling server model.

## Appendix A: glossary

| Term | Plain meaning |
| --- | --- |
| Threat model | The written security contract between a project and the people who run or use it. Not a bug list; it describes the project as it is. |
| Office | The operators' web console at `office.buspilot.org`. |
| Operator | A customer of Buspilot: a school, a driving school, a hotel. Its data is one tenant in the shared database. |
| Operator of the deployment | Whoever runs the Supabase project, the Cloudflare account, this repository, and the hosting repository and its pin (today the Buspilot team). |
| Pin | The Office commit that the hosting repository builds `office.buspilot.org` from; moving it to a newer commit from `main` is what deploys Office changes. |
| Triager | Whoever decides whether an incoming report is a real problem, citing the section that justifies the call. |
| Disposition | The single bucket a report lands in after triage (§1.17). The set is closed. |
| Provenance tag | Who said so: **documented** (a source in this repository or the server model), **maintainer** (confirmed in a question wave), **assumption** (a cautious default to be ratified), **inferred** (an open question; none in this revision). Only the first two can close a report. |
| Close / escalate | Closing tells the reporter "not a problem for us" and needs a documented or maintainer claim. Otherwise the report goes to the maintainer with the intended disposition. |
| Sink | The specific place data flows into: a page, a QR code, a CSV field, a request. |
| Control kind | What an attacker controls: the data, its size or rate, a resource name (an ID, a path), serialized state (a token), or a collaborator's behaviour. |
| CSP | Content Security Policy: a response header that tells the browser which scripts, styles, images and connections the page may use. |
| Publishable key | The public key every client sends to Supabase; it identifies the project, not a person. Row-level security protects the data. |
| Access token, session | What Supabase Auth issues after sign-in; Office keeps it in the browser's `localStorage`. |
| Setup QR, bus phone QR | Codes the crew app scans: the setup code for people's own phones (per operator, no secret), the setup code of one shared phone (with a one-time code, 30 minutes) and the code of a phone that stays in one bus (holds that bus's credential). |
| Staff card, start code | A printed card (QR code) with which a driver signs in on a shared phone together with a PIN; the start code (6 digits, shown once in Office, 7 days) lets the driver choose the PIN. |
| API key | A long secret with which an operator's own system, or one of another company, reads trips or writes notices through the public API; shown once in Office when it is made. |
| Short code | The 7-character public address of a public stop or route, printed on sheets. |
| Security-critical / correctness-only | The tier of a property or disclaimer: whether a violation is a vulnerability or a bug. |
| False friend | Something that looks like a security guarantee but is not (a hidden button looks like a refused action). |
| Silence basis | A disclaimer written because nothing promises the property, rather than because the project stated a limit. It never closes a security-critical report. |
