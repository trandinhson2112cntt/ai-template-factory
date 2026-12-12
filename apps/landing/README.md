# Landing page + waitlist

Marketing site for AI Template Studio, aimed at dev / indie hacker communities. Static HTML/CSS/JS (no build step) on Cloudflare Pages, with a Pages Function that stores waitlist signups in D1.

- `public/`: the page. English is in the HTML; Vietnamese strings are in `public/app.js`. Language comes from `?lang=en|vi`, then the visitor's last choice, then the browser language.
- `functions/api/waitlist.js`: `POST /api/waitlist` (JSON or form body). Validates input, honeypot field `website`, upserts by email (case-insensitive). Stores Cloudflare's country code, never the IP.
- `functions/api/waitlist/stats.js`: `GET /api/waitlist/stats` with `Authorization: Bearer $ADMIN_TOKEN`. Aggregate counts only (no emails), including the **mobile gate**: share of signups answering "Yes, I need an app", against the 30% threshold.
- `migrations/0001_waitlist.sql`: D1 schema.

## What the form asks

| Field | Values | Required |
|---|---|---|
| email | | yes |
| mobile | `need` / `later` / `no` | yes (drives the mobile decision) |
| builds | `landing` `saas` `shop` `dashboard` `booking` `other` (multi) | no |
| role | `indie` `freelancer` `startup` `company` `other` | no |
| os | `mac` `windows` `linux` (which desktop builds to sign first) | no |
| pricing | `byok` `monthly` `lifetime` `unsure` | no |
| note | free text, 500 chars | no |

`lang` and `source` (`utm_source`, `ref` or referrer host) are added automatically. Use links like `https://<site>/?utm_source=hn` per community post to see which channel works.

## Run locally

```bash
cd apps/landing
npm install
cp .dev.vars.example .dev.vars      # ADMIN_TOKEN for the stats endpoint
npm run dev                         # applies migrations to a local D1, serves http://localhost:8788
npm test                            # validation unit tests

curl -H "Authorization: Bearer change-me" http://localhost:8788/api/waitlist/stats
```

## Deploy

The D1 database `ai-template-studio-waitlist` is already created (id in `wrangler.toml`) with `0001_waitlist.sql` applied.

**Option A: Git integration (recommended, auto-deploys on every push to main)**

1. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → pick this repo.
2. Production branch `main`, framework preset *None*, **root directory `apps/landing`**, build command empty, output directory `public`.
3. Save and deploy. The D1 binding `DB` comes from `wrangler.toml`.
4. Project → Settings → Variables and secrets → add `ADMIN_TOKEN` (type *Secret*), then redeploy.

**Option B: from a terminal**

```bash
npx wrangler login
npx wrangler pages project create ai-template-studio-landing --production-branch main
npx wrangler pages secret put ADMIN_TOKEN --project-name ai-template-studio-landing
npm run deploy
```

New migrations: `npm run db:migrate:remote`.

Export the list (for the beta invite email):

```bash
npx wrangler d1 execute ai-template-studio-waitlist --remote --json \
  --command "SELECT email, lang, mobile, os FROM waitlist ORDER BY created_at"
```
