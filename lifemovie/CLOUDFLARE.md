# LifeMovie on Cloudflare

- Site files: static assets. API: `worker/index.js` (Workers) on D1 database `lifemovie`.
- Deploy: Cloudflare dashboard → Workers & Pages → Create → Import a repository → this repo.
  Root directory `/lifemovie`, no build command, deploy command `npx wrangler deploy`, production branch `claude/lifemovie-digital-system-vqd6yi`. Every push to that branch deploys.
- Studio access: phones/emails in D1 `meta` row `admins` (JSON array), e.g. `["0501234567"]`.
- Until connected: `OTP_DEV=1` shows the login code on screen; `PAY_MODE=mock` records payment without charging.
  Turn both off in `wrangler.jsonc` once SMS/email and the payment provider are connected.
- Secrets (ACTIVETRAIL_API_KEY, payment keys) go in the Worker's secrets in the dashboard, never in the repo.
- Local test: `npx wrangler dev`, then `node tools/qa-cf.js http://localhost:8787/ <fixtures> <adminPhone>`.
- Files over 25 MiB cannot be static assets (films are kept under that).

## Automatic deletion (retention)

A daily cron (`17 3 * * *` UTC, `triggers` in wrangler.jsonc) runs `runRetention` in worker/index.js:

- Unpaid drafts (`status: "draft"`) 30 days after the last change: the order, the files it points to (`clients/<uid>/img/<id>`) and `studio/<oid>` are deleted.
- Delivered / archived orders `retentionDays` (studio settings, default 60) after `deliveredAt`: photos, story, hero texts, voice, greetings, uploads, the studio's script/notes and the film link are deleted. The order record stays (code, package, price, payment, dates, contact) with `materialsDeletedAt` and a timeline event.
- Tribute orders: only after the studio marks "הוצע למשפחה" (`familyOfferedAt`), or 14 days after the period.
- Files no doc points to any more, 30 days old, are deleted.

The studio's "מחיקת חומרים" button calls `POST /api/purge` (admin only), which runs the same deletion. The job logs counts only.

Test locally: `npx wrangler dev --local --port 8788 --test-scheduled --persist-to <dir>`, then
`node tools/qa-cf.js http://lm.localhost:8788/ media/demo 0549999999 <dir>` (a port other than 8787 must be opened as `lm.localhost` so the page uses the server).
