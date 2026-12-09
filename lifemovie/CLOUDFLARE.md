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
