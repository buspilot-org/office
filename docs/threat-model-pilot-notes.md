# Threat model: lessons from the Office run

Date: 2026-12-02. The first draft of [`threat-model.md`](../threat-model.md)
(with `threat-model.yaml` and `threat-model.json`) was produced with the
Alpha-Omega `threat-model` plugin, version 1.2.1 at commit `192fd60`
(https://github.com/alpha-omega-security/threat-model, MIT), in draft-first
mode: the agent wrote version 1 from the repository and collected the first
wave of questions for the maintainer in §1.18. This is the second Buspilot
model (buspilot-org/internal#29; this repository's issue is
buspilot-org/office#60), after the server's (buspilot-org/server#83), which it
cites as its sibling. The maintainer answered wave 1 (Q1–Q7) on 2026-12-02,
accepting every proposed answer; the model is *accepted*, with no
**inferred** or **assumption** tag left, and its triage policy is `strict`.

## Time spent

| Phase | Agent wall time | Notes |
|---|---|---|
| Read the issues, the Geolonia skill and question bank, the plugin's references and the server's accepted model | about 15 min | The `/plugin` commands were not used; the skills were copied into `.claude/skills/` from the pinned checkout and kept out of git (`.git/info/exclude`). |
| Recon and surface pass | about 15 min | About 24,000 lines, most of them Vue pages and dialogs that only call the server. The README, `wrangler.jsonc`, `nuxt.config.ts`, the two build scripts, the sign-in pages, the QR and print utilities, the Status page and the branding upload were read directly; the GitHub settings were read with `gh api`; the live headers with `curl -I`. |
| Draft | about 25 min | Most claims are **documented**: the README, the config comments and the source-file headers already state the contract. |
| Backtest, sidecar, JSON export, validator | about 15 min | Synthesized only. The server's sidecar generator was reused with Office's components, properties and mappings. Two validator rounds (below). |
| Fresh-subagent review of the draft, fixes | about 20 min | A reviewer on another model (read-only, no network) checked about 55 quotes and every search command. It found three blocking problems and about fifteen smaller ones, all fixed before wave 1 was sent (the tags and questions named here have since been answered): plain-HTTP reports had no route (now `BY-DESIGN` against `D-HTTP-SERVED`, escalated until Q4); a disclaimer about tokens after sign-out cited a server ID that is about the Engine (now its own inferred `D-TOKEN-AFTER-SIGN-OUT`, Q5); a paging claim cited the wrong source and was wrong (Office pages the shift log up to 20,000 rows). Others: `D-MERGE-IS-DEPLOY` and the lockfile row rested on settings read from GitHub, not on a source (now inferred, Q6); the public-sheet offer rule also covers stops served by a public route; exported files needed a disclaimer; preview sign-in is security-critical; §1.18 questions now each lead with one yes/no sentence, and Q5 and Q6 ask about token lifetime and two-factor sign-in. |
| Apply wave 1, `SECURITY.md`, final fresh-subagent review and fixes | about 30 min | Tags promoted by script; the answers retired one disclaimer's open status (plain HTTP) into a stated limit and closed the four escalated backtest cases. |
| **Total** | **about 120 min agent time** | Plus the maintainer's reading of one wave. |

## Question-bank sections used

- The plugin's required wave-1 questions: scope and intended use (Q1),
  configuration support (Q2), the side-effects inventory (Q3). The
  coexistence question does not apply: there was no `SECURITY.md` and no
  earlier threat-model text.
- Geolonia **A** (hosted service): Q40 roles (→ Q1), Q52 settings outside the
  repository (→ Q4, Q6), Q53 platform logs (→ Q3).
- Geolonia **C** (multi-tenant service), read from the client's side: Q60 the
  tenant boundary's one enforcement point is the server, so Office's
  `x-tenant-isolation` rows route to `P-SESSION-OWN-RIGHTS` and the server's
  `P-TENANT-RLS` (→ Q1); Q69 the app developer's duties become Office's own
  claims (escaping, tokens only in headers).
- Geolonia **E** (GitHub Actions): only to record that the repository runs no
  workflow of its own; the "attacker who runs code next to you" question
  became the fork pull-request question for Workers Builds (→ Q6).
- Geolonia **F** (infrastructure): Q99 and Q100, read for `wrangler.jsonc`,
  Workers Builds and `_headers` instead of CDK stacks (→ Q2, Q6).
- Geolonia **G** (meta): Q110 binding, Q111 policy (→ Q1), Q112 the reporting
  channel (private vulnerability reporting is already enabled; `SECURITY.md`
  follows the waves).

## What the question bank was missing

Written as generic questions with a proposed answer, in the bank's style, for
the next client of a modeled back end:

- *A client of a modeled back end.* "We believe this client holds no data
  and no key beyond the user's own session, so every question of who may read
  or change what belongs to the back end's model; the client's model covers
  what it ships and does in the user's agent, and its role checks are for the
  user. A report found through the client that the back end should refuse is
  triaged against the back end's model. Confirm." This was the first and
  largest question here (Q1); the bank's sections assume the modeled project
  is the enforcement point.
- *Session in browser storage, and the CSP's tier.* "We believe the session
  lives in `localStorage`, so any script in the origin owns it, and the CSP is
  the control that keeps foreign script out; a production response without
  the policy is therefore a vulnerability, not a hardening gap. Confirm the
  tier." (→ Q4)
- *Payloads read by sibling apps.* "We believe a QR code or link the client
  makes is an output to people and to other apps: the model states what goes
  into it and whether it is a credential, and the reading app's model states
  what it does with it. Confirm." (→ §1.8; no question needed, the source
  headers say it.)
- *Preview deployments.* "We believe every branch is deployed to a public
  preview built with the production variables, so a preview talks to
  production data with whatever code the branch holds, and only collaborators
  with write access can create one; pull requests from forks are not built.
  Confirm." (→ Q6)
- *Transport settings outside the repository.* "We believe HTTPS-only
  (redirect and HSTS) is an edge setting the repository does not hold; read
  the live host once and record what it does. Confirm the obligation." (→ Q4;
  the live host answered plain HTTP with the app.)

## What did not fit

- Most of the plugin's eight dimensions are "not applicable" for a static
  client (recursion, callbacks, reference lifecycle, concurrency): 27 of 48
  required rows are N/A; the 18 that no source states were put to the
  maintainer as part of Q1 and confirmed in one answer rather than row by
  row.
- The project-specific dimensions are `x-script-injection` (the console's own
  main risk, since the session is in the browser) and `x-tenant-isolation`
  (to say plainly that Office adds nothing to the server's boundary). The
  server's `x-location-privacy` is not repeated: Office reads positions only
  as the server allows staff.
- §1.7's "Caller must enforce" column reads oddly for a client, where the
  "caller" is the user's own browser; most rows name the server property or
  `D-CLIENT-CHECKS-ADVISORY` instead.
- The model is about 13,000 words against the plugin's 3–8 pages; the contract
  matrix (53 rows) and the copied triage sections are most of it. The
  validator warns, as in every earlier run.

## Validator and exporter notes (at commit `192fd60`)

- A `|` inside backticks in a table cell (`…/r|s/<code>`) splits the row for
  the sidecar script and for GitHub's renderer alike; write the two forms out.
- The quote checker pairs the closing quote of a citation with the next
  double quote in the paragraph, also one inside a `grep` command, and then
  attributes the text in between to the next backticked file name. Single
  quotes in the search commands avoid it; so does putting the file name before
  the quote in the tag.
- A `file:line` citation that lands on a doc comment fails as "comment text";
  cite the line of the statement.
- A claimed property whose first tag is **inferred** may not be
  security-critical (`SC.claimed-inferred-tier`): keep the property's own tag
  **documented** and ask about the tier in §1.18.
- The sidecar `kind` of a property is a closed set (`integrity`,
  `confidentiality`, `authentication`, …); `authorization` fails as "missing
  tier/symptom", which is a misleading message.
- `export_json.py` left the six `trust_boundaries` without text; a small
  script (as for the server) fills them and the `description` after each
  export.

The scripts that regenerate the companions (`gen_sidecar.py`,
`complete_json.py`, `recount.py`) were kept outside the repository.

## Wave 1 (answered 2026-12-02)

The maintainer answered "All as proposed". What each answer settled:

- **Q1** (plugin scope question; Geolonia Q40, Q60, Q111): Office's model
  covers what Office ships and does in the browser; who may read or change
  which row is the server model's. Role checks are for the user. The N/A
  matrix rows, links as plain text and the stop-sheet rule are as written.
  Policy `strict`.
- **Q2** (plugin configuration question; Geolonia Q99): production is
  `pnpm generate` built by Workers Builds with the publishable key; `pnpm
  build`, a secret key and a join link without the fragment are unsupported.
- **Q3** (plugin side-effects question; Geolonia Q53): the outbound list is
  complete, and the access token never goes into a URL, a log or a QR code;
  exported files and printed codes are the operator's records
  (`D-EXPORTED-FILES`, `R-EXPORTED-FILES`).
- **Q4** (Geolonia Q52): plain HTTP on the production host stays a stated
  limit (`D-HTTP-SERVED`) with `R-HTTPS-ONLY` as the operator's duty; the CSP
  is security-critical. Checked again on the answer's day: `http://` still
  answers `200` without a redirect or HSTS, and the CSP header is present.
  Turning on HTTPS-only at Cloudflare is a separate decision, not yet made.
- **Q5**: one-factor sign-in accepted until passkeys (buspilot-org/office#12);
  the hosted project uses Supabase's token defaults (one-hour access tokens,
  refresh-token rotation), as the server's `supabase/config.toml` sets and the
  Supabase GitHub integration applies; Supabase Auth's own answers may tell
  whether an address has an account, a platform matter
  (`D-AUTH-API-ACCOUNT-HINT`).
- **Q6** (Geolonia Q100, Q52): a push to `main` is a deployment without a
  gate; Workers Builds does not build fork pull requests and installs from
  the lockfile; the repository has no workflows of its own, code scanning
  runs in GitHub's default setup and Dependabot security updates are on;
  the maintainer's GitHub and Cloudflare accounts use
  two-factor sign-in. The GitHub organisation does not require two-factor
  sign-in; the model says so rather than claiming an organisation rule.
- **Q7**: what maps tell the style and tile hosts is a stated limit
  (`D-MAP-REQUESTS`).

## Later waves: not needed

The plugin's later waves (inputs and parsers, network and integrity, the
platform and supply chain) were folded into wave 1 for a client this size:
Office parses nothing but the server's JSON and its own form fields, and the
supply-chain questions are Q2 and Q6.

## Candidate issues (kept out of the model)

The model describes Office as it is at `6881d18`. These came up while writing
it and are for the maintainer to file or drop. As of 2026-12-02 only item 1
is filed, and it is done (#64).

1. **Done 2026-12-02 (#64).** **HTTPS-only for office.buspilot.org** (Cloudflare, needs the maintainer's
   OK): turn on the redirect from `http` to `https` and HSTS for the site, or
   add `Strict-Transport-Security` to `_headers`; then remove `D-HTTP-SERVED`.
   On 2026-12-02 `http://office.buspilot.org/` answered `200` with the app.
2. **Refuse a secret key at build time**: `scripts/write-headers.mjs` already
   reads the built config; it could fail the build when `SUPABASE_KEY` is a
   secret or service-role key, as `app/utils/phoneSetup.ts` does for the QR.
3. **Drop the unused Realtime origin from the CSP**: `connect-src` allows the
   project's `wss:` origin, which no code uses.
4. **Warn on "public" where visibility is set**: the server model's
   `R-VISIBILITY-CHOICE` says Office should tell staff that a public route's
   stops are visible to anyone; the hint says so for the map, not for school
   routes. A plain sentence on the route and operator settings would do.
5. **Code-scanning alert on `scripts/write-headers.mjs`** (`js/bad-tag-filter`):
   dismiss it as a false positive with a reason (`KNF-BUILD-SCRIPT-TAG-FILTER`),
   or make the expression case-insensitive so the alert closes on its own.
6. **Branch protection for `main`**: a push to `main` deploys to every staff
   browser; a rule that requires a pull request would match the review policy.
7. **Note the build facts in the README**: Workers Builds does not build
   fork pull requests and installs from the lockfile (confirmed in Q6); the
   README's "Deploys" bullet could say so.
8. **Tighten the return-path check** in `app/pages/login.vue` `safeTarget` to
   also refuse a tab or newline after the first `/`; harmless today because
   the router resolves the path inside the app. (Done with office#175:
   `app/utils/signInTarget.ts`.)

## Follow-up 2026-12-02 (#64)

Later on 2026-12-02 the maintainer turned on the redirect from `http` to
`https` and HSTS for the site in the zone settings (candidate issue 1 above).
Read from outside the same day: `http://office.buspilot.org/` answers `301`
to the same `https://` URL, and HTTPS responses carry
`Strict-Transport-Security: max-age=2592000` (one month, without
`includeSubDomains` or preload). The model now records that as observed
(§1.5, §1.6), `D-HTTP-SERVED` is retired, `R-HTTPS-ONLY` stays as the duty to
keep it so (the short `max-age` is deliberate and may be raised), and the
network attacker's plain-HTTP case routes to
`OUT-OF-MODEL: adversary-not-in-scope` (§1.10): a first plain-HTTP request
before the browser has seen HSTS is a residual limit of HSTS without preload,
out of scope by maintainer ruling (preload is the operator's choice).
The synthesized backtest case for plain HTTP moved accordingly (5
`BY-DESIGN`, 3 `adversary-not-in-scope`). The companions were regenerated
with the same scripts and hand completion as before; the validator still
reports 90 passed, 0 errors and the one length warning.

## Revision 2026-12-10: the hosted deployment moved (office#121)

`office.buspilot.org` is now built from a separate repository that uses
Office as a Nuxt layer and pins a commit from `main`; this repository no
longer deploys or gets previews, and its check runs `pnpm generate`
(office#122). The model changed where it assumed that a merge here deploys,
among others: the trust boundary and reachability of `build-deploy`, the build-source and
fork rows of §1.7, the two adversary rows about branches and forks, the
preview knob, and `R-MAIN-IS-PRODUCTION`, `R-PREVIEW-ACCESS` and
`D-PREVIEWS-PUBLIC` (now for a deployment that has previews).
`D-MERGE-IS-DEPLOY` became `D-PIN-IS-DEPLOY` and `P-PROD-FROM-MAIN` became
`P-PROD-FROM-PINNED-MAIN`; GitHub Actions joined §1.9; §1.3 now excludes the
hosting repository's own additions. The backtest was not re-run: its routing
table is producer-side scratch, not in the repository, and no worked example
in §1.11 cites the renamed IDs. One synthesized case that closed on a wave-1
answer, a pull request from a fork, changed its premise: the fork's code now
runs in the check. It still closes, now on the documented check (read-only
token, no secrets, nothing deployed) instead of that answer. Before this
revision the validator already failed two checks on `main` (the confidence
counts were one tag off, and the prose digest was stale); both are fixed, and
it reports 90 passed, 0 errors and the length warning. The companions were
regenerated with the exporter, and the hand-completed `description` and
`trust_boundaries` were carried over from the previous JSON, with the
`build-deploy` boundary rewritten.
