# Deployment (Vercel + Supabase + Stripe)

This project is a **Next.js 14 (App Router)** app using **Supabase** (Auth/Postgres/Storage) and **Stripe** (payments/subscriptions).

## Pre-deploy checklist

- **CI gates green**: Confirm `.github/workflows/ci.yml` passes (`typecheck`, `lint`, `test:coverage`, and `build`).
- **Apply Supabase migrations**: run/apply SQL in `[supabase/migrations/](supabase/migrations)` to the Supabase project you will use.
- **Do a production build** locally at least once:
  - `npm ci`
  - `npm run typecheck`
  - `npx next lint --max-warnings 0`
  - `npm run test:coverage`
  - `npm run build`
- **Never commit secrets**: put real values in `.env.local` locally and in Vercel Environment Variables for deployment.

## Required environment variables (Vercel)

Set these in **Vercel → Project → Settings → Environment Variables**.

### Supabase

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (**server-only**; do not expose in the browser)

### App (recommended)

- `NEXT_PUBLIC_APP_URL` (your deployed site URL; used to build Stripe redirect URLs)

### Stripe

- `STRIPE_SECRET_KEY` (**server-only**)
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (client-safe)
- `STRIPE_SUBSCRIPTION_PRICE_ID`

Optional (enable later when you wire webhooks):

- `STRIPE_WEBHOOK_SECRET`

### Paid ZIP Fulfillment & Transactional Email

- `DOWNLOAD_TOKEN_SECRET` (**server-only**, minimum 32 random characters; signs portable guest download links)
- `DOWNLOAD_LINK_TTL_DAYS` (optional, `1`–`30`, defaults to `7`)
- `RESEND_API_KEY` (**server-only**, optional in local dev; required in production to email receipt & download links)
- `EMAIL_FROM` (verified Resend sender, e.g. `Capme AI <photos@your-domain.com>`)
- `EMAIL_REPLY_TO` (optional support reply-to email address)

## Deploy steps (Vercel)

1. Push your repository to GitHub (or another git provider Vercel supports).
2. In Vercel, **Import Project** → select your repo.
3. Confirm:
  - Build command: `npm run build`
  - Node: 18+
4. Add the environment variables above.
5. Deploy.

## Private Storage & Watermarked Preview Rollout

Follow this exact zero-downtime order when rolling out private storage for `event-uploads`:

1. **Apply pre-cutover additive migrations** (`20261231000001` through `20261231000004`) to create `branding-assets`, `event-previews`, and `claim-archives` and add preview/fulfillment columns while `event-uploads` remains public.
2. **Deploy the application & sync Inngest** (`/api/inngest`) with `DOWNLOAD_TOKEN_SECRET` (and optionally `RESEND_API_KEY` + `EMAIL_FROM`) configured in Vercel.
3. **Run the backfill script**:
   - Dry-run check: `node scripts/backfill-private-storage.mjs --dry-run`
   - Apply backfill: `node scripts/backfill-private-storage.mjs --apply`
   - Confirm the report prints `Ready for event-uploads lockdown: YES` and exits `0`.
4. **Apply the lockdown cutover migration** (`20261231000005_lockdown_event_uploads_private.sql`) to set `event-uploads.public = false` and drop the public read policy.
5. **Post-cutover verification**:
   - Confirm direct unauthenticated `GET` to `/storage/v1/object/public/event-uploads/<path>` fails (`400`/`404`).
   - Confirm organizer logos, `/organizer/media`, `/admin/media`, `/admin/faces`, `/find-photos` watermarked previews, and paid ZIP downloads all succeed.

## Post-deploy verification (quick smoke test)

### Health endpoint

- Request `GET https://<your-domain>/api/health`
- Confirm HTTP `200` with `Cache-Control: no-store` and JSON payload:
  - `"status": "ok"`
  - `"checks": { "env": "ok", "database": "ok" }`
- A `503` (`"status": "degraded"`) indicates missing/invalid environment variables or unreachable Supabase connectivity.

### Auth gating

- As a logged-out user:
  - Visiting `/admin` should redirect to `/login`
  - Visiting `/organizer` should redirect to `/login`
- As an admin user:
  - `/admin/dashboard` loads
- As an organizer user:
  - `/organizer/dashboard` loads

### Core reads

- Organizer events list loads at `/organizer/events`
- Admin events list loads at `/admin/events`

### Uploads (storage + DB)

- Open `/upload/<eventId>` and upload a small file.
- Confirm:
  - The file appears in Supabase Storage bucket (e.g. `event-uploads` if configured by migrations)
  - A row is inserted into `uploads`

### Stripe (without webhooks)

If you test checkout/subscription flows **without webhooks enabled yet**, expect that some server-side “finalization” that depends on webhooks may be incomplete until you configure the Stripe webhook secret.

## Enable Stripe webhooks later

1. In Stripe Dashboard, add a webhook endpoint pointing to:
  - `https://<your-domain>/api/payments/webhook`
2. Copy the signing secret into Vercel as `STRIPE_WEBHOOK_SECRET`.
3. Redeploy.
4. Run a test payment and confirm your database updates match expectations.

