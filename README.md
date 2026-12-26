# Capme AI

Event and photo management app: organizers create events and share upload links; guests upload photos and claim them; payments and subscriptions are handled via Stripe. Roles: **admin**, **organizer**, **user** (guest).

## Tech stack

- **Next.js 14** (App Router), **React 18**, **TypeScript**
- **Supabase** — Auth, Postgres, Storage (event media), RLS
- **Stripe** — Checkout, webhooks, stored payment methods, subscriptions
- **Tailwind CSS**, **Radix UI**, **shadcn-style** components

## Features

| Area | Description |
|------|-------------|
| **Events** | Create and manage events; budget, status, QR code URL; organizer-scoped. |
| **Uploads** | Guest upload (by event link); organizer/admin media libraries; Storage bucket + RLS. |
| **Claims** | Guests claim photos; organizer/admin approve; linked to payments. |
| **Payments** | One-time (claim) and subscription payments; Stripe Checkout and Customer Portal; webhooks. |
| **Auth** | Supabase Auth; profiles (role, status); login/signup; middleware and auth context. |
| **QR** | Per-event QR codes pointing to upload page; scan tracking. |

## Setup

**Prerequisites:** Node.js 18+, a Supabase project, and a Stripe account (test keys are fine).

```bash
npm install
cp .env.example .env.local
```

Edit `.env.local` with your values (see **Environment variables** below), then:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

**Database:** Run Supabase migrations (e.g. `supabase db push` or apply `supabase/migrations/*.sql` in your project) so tables and RLS match the app.

## Environment variables

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon (public) key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (server-only; never expose to client) |
| `NEXT_PUBLIC_APP_URL` | Optional base URL (used for Stripe redirect URLs) |
| `STRIPE_SECRET_KEY` | Stripe secret key (server-only) |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe publishable key (client-safe) |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret (for `/api/payments/webhook`) |
| `STRIPE_SUBSCRIPTION_PRICE_ID` | Stripe Price ID for subscriptions (Billing → Products in Dashboard) |

Copy variable names from `.env.example`; use placeholder or real values only in `.env.local` (never commit secrets).

## Project structure

```
app/           # Next.js App Router: pages, layouts, API routes (api/, account/, admin/, organizer/, upload/)
components/    # UI components and layouts (ui/, admin-layout, organizer-layout, modals, etc.)
contexts/      # React context (e.g. auth-context)
lib/           # API helpers (events, uploads, claims, payments, subscriptions), Supabase/Stripe clients, types
supabase/      # SQL migrations (profiles, events, uploads, claims, payments, subscriptions, RLS, storage)
docs/          # Architecture and rollout notes
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server |
| `npm run build` | Production build (enforces TypeScript and ESLint checks) |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm run test` | Run Jest tests |
| `npm run test:coverage` | Run Jest tests with coverage thresholds |
| `npm run db:types` | Regenerate Supabase TypeScript definitions from local schema |

## CI & Health Checks

- **GitHub Actions (`.github/workflows/ci.yml`):** Automatically runs `npm ci`, `npm run typecheck`, `npx next lint --max-warnings 0`, `npm run test:coverage -- --ci`, a production `npm audit` report, and `npm run build` on every push and pull request targeting `main`.
- **Operational Health (`GET /api/health`):** Returns HTTP `200` with `{ status: "ok", checks: { env: "ok", database: "ok" } }` when required environment variables and Supabase connectivity are healthy (`503` when degraded).

## Docs

- **`docs/connections.md`** — How events, uploads, claims, payments, auth, and QR connect (DB, API, UI).
- **`DEPLOYMENT.md`** — Step-by-step deployment guide for Vercel + Supabase + Stripe.
