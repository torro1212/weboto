# Accessibility Audit Log

## Audit Scope

Each audit covers:
- **Automated (WCAG 2.2 AA + best practices):** axe-core 4.14.1 run by `tools/a11y/audit.js` in Playwright Chromium.
- **Keyboard:** Tab walk on every state (visible, focus ring, not obscured), skip link, focus after option changes,
  route changes and failed submits, keyboard photo upload.
- **Dialogs:** accessible name, focus in, focus trap, inert background, Escape, focus return.
- **Structure, forms, media, layout:** lang/dir, h1/main, page title per route, autocomplete, error wiring,
  transcripts, autoplay/pause, 320px reflow, text spacing, 200% text.
- **Manual:** focus order and behaviour, Hebrew/RTL reading order, captions (frame grid of each film), wording.
- **Not covered:** screen readers (NVDA, VoiceOver, TalkBack), testing by people with disabilities, review by a
  certified accessibility specialist (מורשה נגישות שירות).

Legal baseline in Israel: Equal Rights for Persons with Disabilities Law (1998) and the Service Accessibility
Regulations (2013) → IS 5568 at level AA (based on WCAG 2.0), plus an accessibility statement and an accessibility
coordinator. Items marked **[2.1/2.2]** below go beyond that baseline (WCAG 2.2 AA recommendations).

---

## Audits

| Date | URL | Branch | Scope | Standard | Tool | Findings | Tester |
|------|-----|--------|-------|----------|------|----------|--------|
| 2026-12-09 | http://localhost:8787/ (wrangler dev: same Worker + D1 as production) | claude/lifemovie-digital-system-vqd6yi | Full site: home, legal pages, login, order wizard, payment, build steps, photo upload, tracking, my orders, studio — desktop 1280×900 and iPhone 13 (24 states each) | WCAG 2.2 AA (legal baseline IS 5568 / WCAG 2.0 AA) | Playwright 1.63 + axe-core 4.14.1 + manual | #1–#27 | Claude |

Results: before — desktop 66 findings, mobile 78 (19 rule types, one of them a harness false positive), plus 12 manual
issues. After — 48 states, 0 findings, 0 best-practice warnings (`a11y_audit/after.json`).
Regression: `tools/qa-e2e.js` 102/102, `tools/qa-cf.js` 22/22.

---

## Detailed Findings

### #1 — CRITICAL: Story choice control used `role="tablist"` with plain buttons
- **Files:** `js/client.js`, `js/app.js`
- **Axe rule:** `aria-required-children` (WCAG 1.3.1, 4.1.2)
- **Impact:** Critical
- **Description:** The "how will you tell the story" switch (build step "הסיפור") announced itself as a tab list but had no tabs, so screen readers described controls that weren't there.
- **Fix:** Segmented controls are now `role="group"` named by their visible label; options keep `aria-pressed`.

### #2 — CRITICAL: Studio message-template select had no name
- **Files:** `js/studio.js`
- **Axe rule:** `select-name` (WCAG 4.1.2)
- **Impact:** Critical
- **Description:** `#tplSel` in the studio order "comms" tab was announced as an unnamed combo box.
- **Fix:** `aria-label="תבנית הודעה"`.

### #3 — HIGH: Form errors were not announced or linked to their fields
- **Files:** `js/services.js`, `js/client.js`, `js/app.js`
- **Axe rule:** Manual + harness `error-wiring`, `aria-invalid` (WCAG 3.3.1; 4.1.3 **[2.1/2.2]**)
- **Impact:** Serious
- **Description:** On login and the contact step, errors appeared only visually: no announcement, no link to the field, no `aria-invalid`, and focus stayed on the submit button.
- **Fix:** Error messages are `role="alert"`; fields with errors get `aria-invalid="true"` and `aria-describedby` to the message (wired automatically by a MutationObserver); focus moves to the first field with an error. Required fields have `aria-required`.

### #4 — HIGH: Gold text links below 4.5:1
- **Files:** `css/app.css`
- **Axe rule:** `color-contrast` (WCAG 1.4.3)
- **Impact:** Serious
- **Description:** "Send again" / "change number" on the code screen and links on "my orders": #9a6d17 on #f7f3ea = 4.14:1.
- **Fix:** Text gold `--goldT:#86600F` (passes 4.5:1); muted text `--mute:#5a6073`.

### #5 — HIGH: Order summary used `<dt>/<dd>` without a valid `<dl>`
- **Files:** `js/client.js`
- **Axe rule:** `definition-list`, `dlitem` (WCAG 1.3.1)
- **Impact:** Serious
- **Description:** Summary rows were not read as label/value pairs.
- **Fix:** Each row is its own `<dl>`; the edit button sits outside it and carries hidden context naming its section ("עריכה: …").

### #6 — HIGH: Dialogs had no name, leaked focus and left the page reachable
- **Files:** `js/ui.js`
- **Axe rule:** `aria-dialog-name` + harness `dialog-name`, `dialog-focus-trap`, `dialog-background` (WCAG 4.1.2, 2.4.3, 1.3.1)
- **Impact:** Serious
- **Description:** Payment and confirm dialogs were unnamed; Tab left the confirm dialog into the page behind it, which stayed readable.
- **Fix:** `ui.modal` names the dialog by its title, moves focus in, traps Tab, makes everything behind it `inert` (except the toast live region), closes on Escape and returns focus to the opener.

### #7 — HIGH: Wizard "exit" link's name didn't contain its visible text
- **Files:** `js/client.js`
- **Axe rule:** `label-content-name-mismatch` (WCAG 2.5.3 **[2.1/2.2]**)
- **Impact:** Serious
- **Description:** Voice-control users saying the visible word could not activate it (7 states).
- **Fix:** Removed the overriding `aria-label`.

### #8 — HIGH: Focused controls hidden under sticky bars
- **Files:** `css/app.css`
- **Axe rule:** Harness `focus-obscured` (WCAG 2.4.11 **[2.1/2.2]**)
- **Impact:** Serious
- **Description:** On build steps and studio pages (mostly mobile), tabbing to chips, "remove photo" and similar buttons put them under the sticky bottom bar or header.
- **Fix:** `scroll-padding-top`/`-bottom` keep focused controls clear of the sticky header and action bar.

### #9 — MEDIUM: No skip link
- **Files:** `index.html`, `js/ui.js`, `js/app.js`, `css/app.css`
- **Axe rule:** Harness `skip-link`; later axe `skip-link`, `region` (WCAG 2.4.1)
- **Impact:** Moderate
- **Description:** Keyboard users had to tab through the header on every page (all 48 states).
- **Fix:** "דילוג לתוכן הראשי" is the first Tab stop; its target is the current view's `<main>` (given `id` and `tabindex="-1"`). The hash router is not triggered.

### #10 — MEDIUM: Same page title on every route
- **Files:** `js/app.js`
- **Axe rule:** Harness `page-title` (WCAG 2.4.2)
- **Impact:** Moderate
- **Description:** Every route was titled "LifeMovie".
- **Fix:** Per-route titles ("מדיניות פרטיות · LifeMovie", "הזמנת סרט · שלב N מתוך M · …").

### #11 — MEDIUM: Heading levels skipped and content outside landmarks
- **Files:** `js/client.js`, `js/studio.js`, `css/app.css`
- **Axe rule:** `heading-order`, `region` (best practice; WCAG 1.3.1)
- **Impact:** Moderate
- **Description:** Tracking page, confirm dialog and studio pages jumped from h1 to h3/h4; tracking and studio headers sat outside landmarks.
- **Fix:** Correct levels with the same look (`h2.as-h3`, `h2/h3.as-h4`); `<header>`/`<main>`/`<nav>` landmarks; studio side nav and tab bar get `aria-current="page"`.

### #12 — LOW: Links opening a new tab without warning
- **Files:** `js/client.js`
- **Axe rule:** Harness `new-window` (WCAG 3.2.5, AAA — advisory)
- **Impact:** Minor
- **Description:** Terms/privacy links in the consent line open a new tab silently.
- **Fix:** Hidden text "(נפתח בלשונית חדשה)".

### #13 — HIGH: Upload controls not usable with the keyboard
- **Files:** `js/client.js`, `js/studio.js`, `js/ui.js`
- **Axe rule:** Manual — keyboard check (WCAG 2.1.1, 2.4.7)
- **Impact:** Serious
- **Description:** Hero photo, period "הוספה", story document, studio video and "upload photos" on tracking were `<label>`s for hidden inputs: not in the Tab order.
- **Fix:** `<span role="button" tabindex="0" data-for="inputId">` opening its input on click, Enter and Space; hidden inputs are `tabindex="-1"` with an `aria-label`. Covered by the harness (`upload-keyboard`).

### #14 — HIGH: Focus lost after re-render
- **Files:** `js/ui.js`, `js/app.js`, `js/client.js`
- **Axe rule:** Manual — keyboard check (WCAG 2.4.3)
- **Impact:** Serious
- **Description:** Choosing an option, moving between steps, playing a film inline or changing route repainted the view and dropped focus to the top of the page.
- **Fix:** Focus is restored to the equivalent element after a repaint; a new step focuses its heading; a route change focuses the page `<h1>`; a film played from the keyboard focuses its player.

### #15 — HIGH: Films had no text alternative *(partly fixed)*
- **Files:** `js/client.js`, `media/demo/transcripts.json`, `css/app.css`
- **Axe rule:** Manual — media check (WCAG 1.2.3)
- **Impact:** Serious
- **Description:** Three sample films; captions are burned in (verified on a frame grid), but there was no text version.
- **Fix:** "תמליל" disclosure under each film with the full narration and captions, loaded on open.
- **Status:** Partly fixed: the transcript does not describe visual-only content (see #22).

### #16 — MEDIUM: Option groups had no name
- **Files:** `js/app.js`
- **Axe rule:** Manual — forms grouping (WCAG 1.3.1)
- **Impact:** Moderate
- **Description:** Chips, mood, music, event and package choices were loose buttons with no group label.
- **Fix:** `role="group"` + `aria-labelledby` to the visible label.

### #17 — MEDIUM: Order progress shown only visually
- **Files:** `js/client.js`
- **Axe rule:** Manual — structure (WCAG 1.3.1)
- **Impact:** Moderate
- **Description:** Wizard steps and the tracking stepper relied on colour and position.
- **Fix:** `<nav aria-label="שלבי ההזמנה">` with `aria-current="step"`; tracking stepper is a list with hidden status text ("(הושלם)", "(השלב הנוכחי)").

### #18 — MEDIUM: Tracking and "no access" pages had no `<main>` or `<h1>`
- **Files:** `js/client.js`, `js/app.js`
- **Axe rule:** Manual — structure (WCAG 1.3.1, 2.4.6)
- **Impact:** Moderate
- **Fix:** Each view renders one `<main>` with one `<h1>` (visually unchanged where needed via `.as-h3` / `.sr-only`).

### #19 — LOW: Error toasts disappeared after ~3 seconds
- **Files:** `js/ui.js`
- **Axe rule:** Manual — cognitive (WCAG 2.2.1)
- **Impact:** Minor
- **Fix:** Errors stay 8s, confirmations 4s, in a polite live region.

### #20 — LOW: Ambiguous "עריכה" buttons
- **Files:** `js/client.js`
- **Axe rule:** Manual (WCAG 2.4.4)
- **Impact:** Minor
- **Fix:** Hidden context naming the section ("עריכה: …").

### #21 — LOW: One-time code submits itself without warning
- **Files:** `js/services.js`
- **Axe rule:** Manual — forms (WCAG 3.2.2)
- **Impact:** Minor
- **Fix:** Visible hint, linked by `aria-describedby`, says the code is checked as soon as 6 digits are typed; field has an `aria-label` and `autocomplete="one-time-code"`.

### #22 — HIGH: Films have no audio description *(deferred)*
- **Files:** media (`media/demo/*`)
- **Axe rule:** Manual — media check (WCAG 1.2.5, AA)
- **Impact:** Serious
- **Description:** Visual-only content (photos, scenes) is not described in audio; the transcript covers narration and captions only.
- **Reason not fixed:** Needs new audio production per film (or an extended described version).
- **Owner:** Site owner / studio.
- **Review date:** Before public launch.

### #23 — LOW: Captions are burned in *(accepted)*
- **Files:** media
- **Axe rule:** Manual — media check (WCAG 1.2.2 met with open captions; advisory)
- **Impact:** Minor
- **Description:** Captions can't be turned off or resized.
- **Reason not fixed:** Production choice; the transcript offers resizable text. Consider adding WebVTT tracks to customer films.
- **Owner:** Studio. **Review date:** next film template update.

### #24 — LOW: Skip link pointed at a missing id
- **Files:** `js/app.js`
- **Axe rule:** `skip-link`, `region` (best practice) — found while re-verifying #9
- **Impact:** Minor
- **Fix:** The link's `href` follows the current `<main>` id.

### #25 — LOW: `role="button"` on `<label>`
- **Files:** `js/client.js`, `js/studio.js`, `js/ui.js`
- **Axe rule:** `aria-allowed-role` (best practice) — found while re-verifying #13
- **Impact:** Minor
- **Fix:** Upload controls are `<span role="button">` (see #13).

### #26 — CRITICAL: Hidden file inputs lost their label *(introduced by #25, fixed before release)*
- **Files:** `js/client.js`, `js/studio.js`
- **Axe rule:** `label` (WCAG 4.1.2)
- **Impact:** Critical
- **Fix:** `aria-label` on each hidden file input.

### #27 — MEDIUM: Studio heading order
- **Files:** `js/studio.js`, `css/app.css`
- **Axe rule:** `heading-order` (best practice) — remaining part of #11
- **Impact:** Moderate
- **Fix:** Card titles are `h2` (look unchanged); sub-headings `h3`.

### Not site issues (test-harness false positives, harness corrected)
- `dialog-missing` on home: films play in place, not in a dialog. Replaced by an inline-player focus check.
- Payment dialog contrast 4.45:1: measured during the 0.18s fade-in. The harness now waits for the animation.
- Skip link "not first": the harness started tabbing from the wrong point. Now starts from the top of the document.
- Confirm dialog "background not inert": the toast live region must stay reachable to announce. Excluded.
- Mobile keyboard upload, once: the step was still repainting. The harness re-finds the control and retries.

---

## Summary

**Total findings: 27** (12 automated, 11 manual, 4 found while re-verifying)
- Critical: 3 (fixed)
- High/Serious: 10 (8 fixed, 1 partly fixed: #15 transcript, 1 deferred: #22 audio description)
- Medium/Moderate: 7 (fixed)
- Low/Minor: 7 (6 fixed, 1 accepted: #23 burned-in captions)

**All findings resolved:** No. Open: #22 (audio description), #15 (transcript without visual description), #23 (accepted). Not yet tested: screen readers
(NVDA, VoiceOver, TalkBack), users with disabilities, certified accessibility specialist review.
