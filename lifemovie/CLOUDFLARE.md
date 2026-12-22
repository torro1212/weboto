# LifeMovie on Cloudflare

- Site files: static assets. API: `worker/index.js` (Workers) on D1 database `lifemovie`.
- Deploy: Cloudflare dashboard → Workers & Pages → Create → Import a repository → this repo.
  Root directory `/lifemovie`, no build command, deploy command `npx wrangler deploy`, production branch `claude/lifemovie-digital-system-vqd6yi`. Every push to that branch deploys.
- Studio access: phones/emails in D1 `meta` row `admins` (JSON array), e.g. `["0501234567"]`.
- Until connected: `OTP_DEV=1` shows the login code on screen; `PAY_MODE=mock` records payment without charging.
  Turn both off in `wrangler.jsonc` once SMS/email and the payment provider are connected.
- Secrets (ACTIVETRAIL_API_KEY for SMS, RESEND_API_KEY for email, payment keys) go in the Worker's secrets in the dashboard, never in the repo.
- Payment (Cardcom, `PAY_MODE=cardcom`): Worker secrets `CARDCOM_TERMINAL` (the terminal number) and `CARDCOM_API_NAME` (the API user name). Until both exist, payment answers 503 `provider_setup` and the page says payment opens soon. Optional `CARDCOM_DOC_TYPE` changes the document Cardcom issues (default `Receipt`, without VAT). `CARDCOM_TEST=1` (test copies only) uses Cardcom's public test terminal. Cardcom's server calls `/api/cardcom/hook`; the customer comes back through `/api/cardcom/back`; neither marks anything paid until the server has asked Cardcom (GetLpResult).
- Meta Conversions API (`/api/m`, and the Purchase from Cardcom's approval): Worker secret `META_CAPI_TOKEN` (Events Manager > the LifeMovie dataset > Settings > Conversions API > Generate access token). Without it nothing is sent. Optional `META_CAPI_TEST` = the code from Events Manager > Test events (remove it after testing), `META_CAPI_VER` (default `v26.0`), `META_DATASET`. Only visitors who tapped "מאשר/ת" send anything; the server sends the same event ids as the pixel, so Meta counts each event once.
- Local test: `npx wrangler dev`, then `node tools/qa-cf.js http://localhost:8787/ <fixtures> <adminPhone>`.
- Files over 25 MiB cannot be static assets (films are kept under that).

## Login with Google

Next to the one-time code (SMS / email), not instead of it. The account comes from the email Google confirms, so it is the same account as an email code to that address; drafts saved before the login move in as with a code.

- Google Cloud Console → APIs & Services → OAuth consent screen: app name LifeMovie, the site's domain `lifemovie.co.il`, scopes `openid` and `email` only. Publish it ("In production"), or only test users can sign in.
- Credentials → Create credentials → OAuth client ID → Web application. Authorized redirect URI: `https://lifemovie.co.il/api/auth/google/callback` (www is sent to the bare domain first, so it needs none).
- Worker secrets: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Without both, `/api/hello` has no `google`, the button is hidden and `/api/auth/google/*` answers 404.
- Flow (worker `googleRoute`): `/start` sets a signed state + nonce cookie (path `/api/auth/google/`, 10 minutes) and goes to Google; `/callback` checks the state, trades the code for the ID token with Google, checks issuer, audience, expiry, nonce and `email_verified`, keeps the email 2 minutes under a one-use key (only its hash in D1 `meta`, `glogin:*`) and sends the browser to `#google-<page>`; the page posts `/claim` and gets the same answer as `/api/otp/verify`.
- Tests: `tools/google-test.mjs` (worker), `tools/google-login-ui-test.mjs` (login page and the return).

## Stored files (R2)

Photos and the customer's documents are kept in the R2 bucket `lifemovie-files`, bound as `FILES` in wrangler.jsonc (D1 alone holds 500 MB on the Free plan, about a dozen open orders of photos). The finished film is delivered outside the site.

- Before the first deploy with this binding: enable R2 on the account (dashboard → R2) and create the bucket `lifemovie-files`. A deploy fails while the bucket does not exist.
- Upload: `POST /api/upload/start` → `PUT /api/upload/part?id=&n=` (16 MiB parts, a Worker takes at most 100 MB per request) → `POST /api/upload/finish`. `POST /api/upload/delete` removes one.
- The studio may upload a file for a customer (`for: <clientId>`), so the file is the customer's.
- Limits: only logged-in users upload (the order wizard asks for the code before the photos; a visitor before login gets 401 `login`, because anyone can make any number of anonymous visitors). A customer 600 MB per file and 4 GB in all; the studio 8 GB per file. At most 6 unfinished uploads per customer. Only images, video, audio and PDF.
- Reading: `GET /f/<id>` with byte ranges. Only the file's customer and the studio may open it: the login token rides in an HttpOnly cookie `lm_t` (path `/f/`), set by `/api/anon`, `/api/otp/verify` and `/api/me`. Anyone else gets 404, even with the link.
- On login, an anonymous visitor's files move to the account with their orders.
- Check page for the studio: `/qa/r2-check.html` uploads two test files with the admin's own login, reads them back, checks a stranger gets 404, and deletes them. Every `/qa/` page opens only for an admin (worker `qaPage`, cookie `lm_qa`, path `/qa/`, 12 hours, set by `/api/me` and `/api/otp/verify` for admins only); anyone else gets 404. To remove it, delete `qa/`.
- Without the binding the site still runs: `/api/hello` says `files: false`, photos stay as D1 docs and file uploads are not offered.

## Automatic deletion (retention)

A daily cron (`17 3 * * *` UTC, `triggers` in wrangler.jsonc) runs `runRetention` in worker/index.js:

- Unpaid drafts (`status: "draft"`) 30 days after the last change: the order, the files it points to (`clients/<uid>/img/<id>` and `/f/<id>`) and `studio/<oid>` are deleted.
- Delivered / archived orders `retentionDays` (studio settings, default 60) after `deliveredAt`: photos, story, hero texts, voice, greetings, uploads, the studio's script/notes and the film link are deleted. The order record stays (code, package, price, payment, dates, contact) with `materialsDeletedAt` and a timeline event.
- Tribute orders: only after the studio marks "הוצע למשפחה" (`familyOfferedAt`), or 14 days after the period.
- Files no doc points to any more, 30 days old, are deleted (D1 photo docs and R2 files). Unfinished R2 uploads are aborted after a day.

The studio's "מחיקת חומרים" button calls `POST /api/purge` (admin only), which runs the same deletion. The job logs counts only.

Test locally: `npx wrangler dev --local --port 8788 --test-scheduled --persist-to <dir>`, then
`node tools/qa-cf.js http://lm.localhost:8788/ media/demo 0549999999 <dir>` (a port other than 8787 must be opened as `lm.localhost` so the page uses the server).
