# Wrytole Business Hub — Cloudflare edition

This is a Cloudflare Workers web app, not a static-only site. It uses:
- Workers for the API and same-origin media delivery
- D1 for accounts, sessions, advertisements and media metadata
- R2 for uploaded images and videos
- Worker static assets for the responsive web-app interface

## 1. Create the R2 bucket (this is the storage bucket)

In Cloudflare Dashboard:
1. Open **R2 Object Storage**.
2. Select **Create bucket**.
3. Name it exactly `wrytole-business-media`.
4. Keep the bucket private. Do not enable public `r2.dev` access.
5. You do not need to create folders inside it.

The Worker accesses the bucket through the `MEDIA` binding in `wrangler.toml`. The binding is the link. No R2 access key or secret belongs in browser files.

## 2. Create the D1 database

From a terminal in this project folder, run:

```bash
npm install
npx wrangler login
npx wrangler d1 create wrytole-business-db
```

Copy the database ID returned by Cloudflare. Open `wrangler.toml` and replace `REPLACE_WITH_D1_DATABASE_ID` with that exact ID.

## 3. Apply the database schema

Run:

```bash
npx wrangler d1 migrations apply wrytole-business-db --remote
```

This creates user accounts, sessions, adverts and media metadata tables.

## 4. Deploy

```bash
npm run deploy
```

Cloudflare will deploy the Worker and the static app assets together. Connect your custom domain in the Worker settings or Cloudflare dashboard after the first deployment.

## 5. How the R2 binding works

This project contains:

```toml
[[r2_buckets]]
binding = "MEDIA"
bucket_name = "wrytole-business-media"
```

The backend writes uploads with `env.MEDIA.put(...)` and reads them with `env.MEDIA.get(...)`. Public browser code never receives R2 credentials. The Worker only serves media attached to a currently published, unexpired advert (or an advertiser's own uploaded file while signed in).

## Current first-release behaviour

- Public browsing without an account.
- Email/password registration and login.
- Advertiser identity displayed on each post.
- Public feed sorted newest first.
- Posted timestamp, elapsed time and remaining one-year listing lifetime.
- Images in common browser-supported formats.
- Videos with browser-checked duration up to 30 seconds.
- External links displayed with an outbound arrow.
- Skeleton loading cards.
- Responsive layout with a floating mobile pill and central create button.
- Owner-only editing and deletion.
- Advertisements expire 365 days after publishing, disappear from the public feed and are cleaned up by a daily scheduled Worker task.

## Important limitations before a public launch

1. The upload limit is 30 MB per file and 10 files per post. This is an initial safe cap; it can be changed after deciding your storage budget and traffic expectations.
2. The 30-second video duration is checked in the browser and checked again against the duration value sent to the Worker. A determined attacker can forge browser metadata. Strict server-side media-duration verification needs a media-processing service or trusted transcoding pipeline.
3. Email verification, password-reset email delivery, OAuth providers, abuse reporting/moderation, and payment/advertising revenue features are not included in this first migration package.
4. Account passwords are hashed using PBKDF2 via Web Crypto; session cookies are HttpOnly, Secure and SameSite=Lax. Before broad public launch, add Cloudflare Turnstile and stronger IP-based rate limiting.
5. The project does not import Supabase accounts, adverts or files. It is a new Cloudflare database and bucket. Do not delete your old Supabase project or its data until you decide whether you need a migration.
6. The UI uses common web standards and responsive CSS. It is designed for current mobile and desktop browsers.

## Project structure

- `public/index.html` — web app interface
- `public/assets/styles.css` — responsive UI and floating navigation
- `public/assets/app.js` — browser application
- `public/privacy.html` — privacy notice starter
- `src/index.js` — Cloudflare Worker API and R2 media delivery
- `migrations/0001_initial.sql` — D1 schema
- `wrangler.toml` — Worker, D1 and R2 bindings
