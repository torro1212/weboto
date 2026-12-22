# Accessibility tests

`audit.js` runs the real site in Chromium (desktop 1280×900 and iPhone 13) and fails on accessibility
regressions. Run it before every release and after any change to markup, CSS or the order flow.

```
npm ci
npm i --no-save playwright && npx playwright install chromium   # once, if Playwright isn't installed
npx wrangler dev --local                                        # terminal 1: the Worker + a local D1
npm run test:a11y                                               # terminal 2: exits 1 on any non-advisory finding
```

The local server must run with `OTP_DEV=1` (the default in `wrangler.jsonc`), so the login code comes back
to the page. Studio checks need an admin phone in the local database (once):

```
npx wrangler d1 execute lifemovie --local --command "INSERT INTO meta(k,v) VALUES('admins','[\"0549999999\"]') ON CONFLICT(k) DO UPDATE SET v=excluded.v"
```

The server sends at most 5 login codes an hour to one phone and each run uses one per viewport for the admin
phone, so after a few runs in an hour the studio login is refused. Clear the local log to continue:
`npx wrangler d1 execute lifemovie --local --command "DELETE FROM sendlog; DELETE FROM otp;"`.
Never point the test at production: it creates orders.

Options: `node tools/a11y/audit.js [baseUrl] [--only desktop|mobile] [--json out.json] [--admin phone] [--fixtures dir] [--strict]`.

## What it checks

On every page and state (24 per viewport: home, legal pages, login, each order step, payment dialog, every
build step, photo upload, order tracking, my orders, studio pages and order tabs):

- **axe-core** with the WCAG 2.0, 2.1 and 2.2 A/AA rules plus best practices (best practices are reported
  as advisory and don't fail the run).
- **Structure:** `lang="he"` and `dir="rtl"`, one `<h1>`, one `<main>`, a skip link, a unique page title per route.
- **Keyboard:** Tab through up to 60 stops; each focused element must be visible, have a focus ring and not be
  hidden under a sticky header (2.4.7, 2.4.11). The skip link must be the first stop and move focus to `<main>`.
  Choosing an option or changing route must keep focus in a sensible place (2.4.3). Photo upload must work
  from the keyboard (2.1.1).
- **Forms:** autocomplete tokens on name, phone, email and the one-time code; after a failed submit, focus moves
  to the first error and the field is `aria-invalid` and described by its error message (3.3.1, 4.1.2).
- **Dialogs** (film popup, payment, confirm): accessible name, focus moves in, Tab stays inside, the page behind
  is inert, Escape closes, focus returns.
- **Media:** no sound autoplays, the muted home trailer has a pause button, every film has a text transcript.
- **Layout:** no horizontal scroll at 320px (1.4.10), no clipped text with WCAG text spacing (1.4.12) or at 200%
  text size (1.4.4).

## What it can't check

Automated checks find only part of the problems. Before claiming conformance, also test with NVDA + Chrome,
VoiceOver on iPhone and TalkBack, and have the site reviewed by a person (in Israel, a certified accessibility
specialist — מורשה נגישות שירות). See `a11y_audit/AUDIT_LOG.md` for the last full audit and its open items.
