# Security policy

## Reporting a vulnerability

Please report security problems privately, through GitHub's private
vulnerability reporting: open the **Security** tab of this repository and
choose **Report a vulnerability**. Do not open a public issue for a security
problem.

Please include what you found, how to reproduce it, and which commit or
deployment you tested.

## What we treat as a vulnerability

The security contract of this repository is its threat model,
[`threat-model.md`](threat-model.md) (with the machine-readable
[`threat-model.yaml`](threat-model.yaml) and
[`threat-model.json`](threat-model.json)). It says which inputs and
adversaries Office treats as untrusted, which properties it promises
(§1.11), which it does not (§1.12), and what the operator of a deployment
must do (§1.13).

- A report that breaks a property in §1.11 is a vulnerability. The most
  important ones: Office sends nothing to Supabase but the staff member's own
  session and the publishable key; text that people wrote is never rendered
  as markup, and CSV exports defuse spreadsheet formulas; every page is
  served with a Content Security Policy that allows only the site's own
  scripts (its inline scripts by hash); after sign-in Office sends you only to a page of this site; the
  setup QR code for people's own phones holds no secret, and public QR sheets hold only the
  short-code link.
- A report about a property listed in §1.12 (for example, that the
  navigation hides pages a role cannot use but does not enforce it, or that a
  bus phone's QR code is that bus's credential, that a shared phone's QR
  code holds a one-time code, or that whoever has a driver's staff card and
  its unused start code can sign in as that driver on a shared phone) is a known limit, and we
  close it citing the model. One you may meet first: staff sign in with one
  factor, an email code (`D-SINGLE-FACTOR-SIGN-IN`).
- What a staff member may read or change is decided by the server's
  row-level security. Reports about that belong in
  [buspilot-org/server](https://github.com/buspilot-org/server), whose
  threat model covers it, even when you found them through Office.

## Supported versions

The hosted console at office.buspilot.org runs a commit from `main`, pinned
and moved forward by the maintainers, so a fix on `main` can take a little
while to reach it. There are no releases yet; fixes go to `main`.
