# Connections

How **events**, **uploads**, **claims**, **payments**, **auth**, and related features connect to the system: database, API, and UI.

---

## Status overview

| Area | Database | API | UI | Status |
|------|----------|-----|-----|--------|
| **Events** | Done | Done | Done | **Completed** |
| **Uploads** | Done (table + Storage + RLS) | Done | Done (guest upload, organizer media, admin media) | **Completed** |
| **Claims** | Done (table + aggregates) | Done (claims lib + routes) | Done (organizer/admin claims wired to API) | **Completed** |
| **Payments** | Done (table + aggregates) | Done (checkout, webhook, organizer, admin) | Organizer/admin dashboards wired to API | **Completed** |
| **Auth** | Done (profiles) | Done (GET /api/auth/profile) | Login, signup, middleware, auth-context | **Completed** |
| **QR scan** | Done (qr_scan_events) | Done (POST /api/events/[id]/track-scan) | Guest upload page | **Completed** |
| **Organizers (admin)** | Done (profiles + view) | Done (GET /api/admin/organizers) | Admin organizers, admin event edit | **Completed** |
| **Faces** | Done (`public.faces` + RLS + `uploads.indexing_status`) | Done (`/api/inngest`, `/api/admin/faces`, `/api/admin/faces/reindex`, `/api/find-photos/search`) | Done (Admin Face Library, `/find-photos`, media indexing badges) | **Completed** |

**Completed connections**
- **Faces & Find-photos:** Full stack — `public.faces` + `uploads.indexing_status` migration (`20261228000001_create_faces_and_upload_indexing.sql`), [lib/rekognition.ts](../lib/rekognition.ts) (`sharp` normalization + isolated per-event AWS Rekognition collections), [lib/face-matching.ts](../lib/face-matching.ts), Inngest v4 workers ([lib/inngest/client.ts](../lib/inngest/client.ts), [lib/inngest/functions/face-indexing.ts](../lib/inngest/functions/face-indexing.ts), `app/api/inngest/route.ts`), upload/delete hooks, `POST /api/find-photos/search` (with `no_face_detected` + `provider_unconfigured` graceful handling), `GET /api/admin/faces`, `POST /api/admin/faces/reindex`, [app/admin/faces/page.tsx](../app/admin/faces/page.tsx) (bounding-box overlay + re-index action), and [components/media/media-library-view.tsx](../components/media/media-library-view.tsx) indexing status badges.
- **Events:** Full stack — `events` table, `events_with_aggregates` view, [lib/events-api.ts](../lib/events-api.ts), GET/POST/PATCH routes, organizer/admin/guest UI all wired.
- **Uploads:** Full stack — `uploads` table, `event-uploads` Storage bucket, RLS, [lib/uploads-api.ts](../lib/uploads-api.ts), POST/GET `/api/events/[id]/uploads`, GET `/api/uploads`, guest upload pages (real), organizer Media Library, admin Media Manager.
- **Auth:** Supabase Auth, `profiles` table, [lib/supabase/client.ts](../lib/supabase/client.ts), [contexts/auth-context.tsx](../contexts/auth-context.tsx), GET /api/auth/profile, [middleware.ts](../middleware.ts) (redirects by role/status).
- **QR scan:** `qr_scan_events` table, POST /api/events/[id]/track-scan, [app/upload/[eventId]/page.tsx](../app/upload/[eventId]/page.tsx).
- **Organizers:** GET /api/admin/organizers, `profiles` + `events_with_aggregates` (event_count, total_revenue).
- **Claims:** Full stack — `claims` table and `events_with_aggregates.claims_count`, [lib/claims-api.ts](../lib/claims-api.ts), GET `/api/organizer/claims`, GET `/api/admin/claims`, PATCH `/api/claims/[id]`, organizer and admin Claims pages now use real data instead of mocks.
- **Organizer QR Codes:** [app/organizer/qr-codes/page.tsx](../app/organizer/qr-codes/page.tsx) uses `GET /api/organizer/events` for real events and generates QR codes to `/upload/{eventId}`, with scan counts from `events_with_aggregates.qr_scans_count`.

- **Payments:** Full stack — [lib/payments-api.ts](../lib/payments-api.ts), [lib/stripe-customer.ts](../lib/stripe-customer.ts), checkout, webhook, verify-session, organizer/admin payments APIs. **Stored payment methods:** `profiles.stripe_customer_id`, GET `/api/payments/customer`, POST `/api/payments/setup-intent`, [app/account/payment-methods/page.tsx](../app/account/payment-methods/page.tsx). **Subscriptions:** `subscriptions` table, [lib/subscriptions-api.ts](../lib/subscriptions-api.ts), GET/POST `/api/subscriptions`, `/api/subscriptions/create`, `/api/subscriptions/portal`; webhooks `customer.subscription.*`; [app/account/subscriptions/page.tsx](../app/account/subscriptions/page.tsx). Set `STRIPE_SUBSCRIPTION_PRICE_ID` (Stripe Dashboard → Billing → Products) and configure Customer Portal.

**Pending operational setup**
- Apply `supabase/migrations/20261228000001_create_faces_and_upload_indexing.sql` in Supabase and configure AWS Rekognition + Inngest environment variables for live face indexing and selfie matching (until configured, uploads stay `pending` and `/find-photos` returns `provider_unconfigured`).

---

## 1. Database

```mermaid
flowchart TB
  subgraph tables [Tables]
    profiles["profiles\n(id, email, full_name,\nrole, status)"]
    events["events\n(id, name, date, status, budget,\nqr_code_url, organizer_id)"]
    uploads["uploads\n(event_id → events.id)\nfile_url, file_type, uploader_*"]
    claims["claims\n(event_id → events.id)\nselfie_url, payment_status, user_email"]
    payments["payments\n(claim_id → claims.id)\namount, stripe_id, status"]
    qr_scan_events["qr_scan_events\n(event_id → events.id)"]
    faces["faces\n(event_id, upload_id,\nrekognition_collection_id,\nrekognition_face_id,\nbounding_box, confidence)"]
  end
  subgraph view [View]
    agg["events_with_aggregates\n(events + organizer_id,\nuploads_count, claims_count,\nrevenue, qr_scans_count, budget)"]
  end
  profiles -->|"organizer_id"| events
  events -->|"1:N"| uploads
  events -->|"1:N"| claims
  events -->|"1:N"| qr_scan_events
  claims -->|"1:N"| payments
  uploads -->|"upload_id"| faces
  events -->|"event_id"| faces
  events --> agg
  uploads --> agg
  claims --> agg
  payments --> agg
```

The `events` table has a `budget` column. The view `events_with_aggregates` exposes `qr_scans_count` and `budget` (used by [lib/events-api.ts](../lib/events-api.ts)).

| Connection | From | To | Description |
|------------|------|-----|-------------|
| **events.organizer_id** | events | profiles | Owner of the event (creator); organizer comes from profiles in app. RLS limits insert/update/delete to organizer. |
| **uploads.event_id** | uploads | events | Each upload belongs to one event. FK with `on delete cascade`. |
| **claims.event_id** | claims | events | Each claim belongs to one event. FK with `on delete cascade`. |
| **payments.claim_id** | payments | claims | Each payment is for one claim (revenue is summed per event via claims). FK with `on delete cascade`. |
| **qr_scan_events.event_id** | qr_scan_events | events | Each scan record belongs to one event (QR scan tracking). |
| **faces.event_id / faces.upload_id** | faces | events, uploads | Each indexed Rekognition face belongs to one event collection and one upload (`on delete cascade`). RLS allows `SELECT` only for admins and owning organizers; writes run server-side via service role. |
| **events_with_aggregates** | view | events, uploads, claims, payments | Read-only view: one row per event with `organizer_id`, `uploads_count`, `claims_count`, `revenue`, `qr_scans_count`, `budget`. |

---

## 2. API

| Route | Methods | Auth | Purpose |
|-------|--------|------|---------|
| `/api/events` | GET, POST | GET public; POST auth | List all events; create event (organizer_id set server-side). |
| `/api/events/[id]` | GET, PATCH | GET public; PATCH auth | Get one event; update event (RLS). |
| `/api/events/[id]/uploads` | GET, POST | Public | List uploads for event; multipart upload (service-role). |
| `/api/events/[id]/track-scan` | POST | Public | Record QR scan (idempotent; qr_scan_events). |
| `/api/find-photos/search` | POST | Public (rate-limited) | Validates selfie magic bytes, searches event's Rekognition collection, creates pending `claims` row with `matched_media_ids` (selfie discarded in memory). |
| `/api/inngest` | GET, POST, PUT | Inngest | Serves `indexUploadFacesFn`, `cleanupUploadFacesFn`, and `reindexPendingUploadsFn`. |
| `/api/admin/faces` | GET | Admin (RLS) | Paginated `public.faces` detections joined with `uploads` and `events`, plus pipeline KPI counts and `providerConfigured`. |
| `/api/admin/faces/reindex` | POST | Admin (rate-limited) | Counts eligible pending/failed image uploads and dispatches `capme/faces.reindex.requested` to Inngest. |
| `/api/uploads` | GET | Auth | List uploads by eventId or eventIds (RLS). |
| `/api/uploads/[id]` | DELETE | Organizer/Admin (RLS) | Deletes upload row, removes Storage object, and schedules `capme/upload.deleted` Rekognition cleanup (with direct fallback). |
| `/api/organizer/events` | GET | Auth | List current organizer's events. |
| `/api/admin/organizers` | GET | Admin | List organizers (profiles + event_count, total_revenue from view). |
| `/api/admin/payments` | GET | Admin | List all payments (eventId, status filters). |
| `/api/organizer/payments` | GET | Organizer | List payments for organizer's events (eventId, status filters). |
| `/api/payments/checkout` | POST | Public | Create Stripe Checkout Session for photo download. |
| `/api/payments/webhook` | POST | Stripe | Stripe webhook (checkout.session.completed, charge.refunded). |
| `/api/payments/verify-session` | GET | Public | Verify Stripe session after redirect (payment success page). |
| `/api/payments/refund` | POST | Organizer/Admin | Refund a succeeded payment (body: paymentId, optional amount in dollars). |
| `/api/payments/customer` | GET | Auth | Get or create Stripe Customer for current user (stored payment methods). |
| `/api/payments/setup-intent` | POST | Auth | Create SetupIntent for current user's Customer (add card via Elements). |
| `/api/subscriptions` | GET | Auth | Current user's subscription (from DB). |
| `/api/subscriptions/create` | POST | Auth | Create Stripe Checkout Session for subscription. |
| `/api/subscriptions/portal` | POST | Auth | Create Stripe Billing Portal session (manage plan, payment methods, invoices). |
| `/api/auth/profile` | GET | Auth | Current user profile (role, status) from profiles. |

Event reads use [lib/events-api.ts](../lib/events-api.ts), which maps DB/view rows to the app `Event` type (including aggregates, qrScans, budget). Uploads use [lib/uploads-api.ts](../lib/uploads-api.ts).

### External services and env

- **Supabase:** URL and anon key (browser + server), service role key (server only). Used for: Auth (login/signup/session), DB (events, uploads, claims, payments, profiles, events_with_aggregates, qr_scan_events, faces), Storage (bucket `event-uploads`). Files: [lib/supabase.ts](../lib/supabase.ts), [lib/supabase/client.ts](../lib/supabase/client.ts), [lib/supabase/server.ts](../lib/supabase/server.ts).
- **Env vars:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (from [.env.example](../.env.example)). **Stripe:** `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` (server helpers in [lib/stripe.ts](../lib/stripe.ts), client in [lib/stripe-client.ts](../lib/stripe-client.ts)).

---

## 3. UI (pages and flows)

| Page / flow | How it connects |
|-------------|------------------|
| **Auth – Login** | [app/login/page.tsx](../app/login/page.tsx): Supabase Auth; set role in `profiles`. |
| **Auth – Signup** | [app/signup/page.tsx](../app/signup/page.tsx): Supabase Auth + insert `profiles`. Middleware redirects by role/status; GET /api/auth/profile after login. |
| **Organizer – My Events** | `GET /api/organizer/events` → list only that organizer’s events; copy upload link; view modal `?view={id}`. |
| **Organizer – Create event** | `POST /api/events` from [CreateEventModal](../components/create-event-modal.tsx) (sets `organizer_id` server-side); then navigate to events (optionally `?view={newId}`). |
| **Organizer – QR Codes** | [app/organizer/qr-codes/page.tsx](../app/organizer/qr-codes/page.tsx): `GET /api/organizer/events` for real events, generates QR codes to `/upload/{eventId}`, shows scan counts. |
| **Admin – Events** | `GET /api/events` → list; `POST /api/events` create; `PATCH /api/events/[id]` edit; export CSV. |
| **Admin – Organizers** | GET /api/admin/organizers; event edit uses same for organizer dropdown. |
| **Admin – Claims** | [app/admin/claims/page.tsx](../app/admin/claims/page.tsx) uses GET `/api/admin/claims` + PATCH `/api/claims/[id]`. |
| **Organizer – Claims** | [app/organizer/claims/page.tsx](../app/organizer/claims/page.tsx) uses GET `/api/organizer/claims` + GET `/api/organizer/events` + PATCH `/api/claims/[id]`. |
| **Admin – Payments** | GET /api/admin/payments + GET /api/events. [app/admin/payments/page.tsx](../app/admin/payments/page.tsx). |
| **Organizer – Payments** | GET /api/organizer/payments + GET /api/organizer/events. [app/organizer/payments/page.tsx](../app/organizer/payments/page.tsx). |
- **AWS Rekognition & Inngest:** `AWS_REKOGNITION_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, optional `AWS_REKOGNITION_COLLECTION_PREFIX` (default `capme-event`) and `AWS_REKOGNITION_MATCH_THRESHOLD` (default `85`, clamped `50..99`); `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` (optional locally with `npx inngest-cli@latest dev`). Helpers in [lib/env.ts](../lib/env.ts), [lib/rekognition.ts](../lib/rekognition.ts), [lib/face-matching.ts](../lib/face-matching.ts), and [lib/inngest/client.ts](../lib/inngest/client.ts).
- **Admin – Face Library:** [app/admin/faces/page.tsx](../app/admin/faces/page.tsx): wired to `GET /api/admin/faces` and `POST /api/admin/faces/reindex` (pipeline KPIs, bounding-box inspection dialog, pagination).
| **Guest – Upload by link** | [app/upload/[eventId]/page.tsx](../app/upload/[eventId]/page.tsx): GET /api/events/[eventId]; POST /api/events/[id]/track-scan when guest lands; POST /api/events/[id]/uploads. |
| **Guest – Upload event photos** | `GET /api/events` in [app/upload-event-photos/page.tsx](../app/upload-event-photos/page.tsx) to choose event by ID/name. |
| **Guest – Find photos** | [app/find-photos/page.tsx](../app/find-photos/page.tsx): `GET /api/events` (with `?event=` deep-link) and `POST /api/find-photos/search` (handles `ok`, `no_matches`, `no_face_detected`, and `provider_unconfigured`). |

---

## 4. App types

Events use the shared [Event](../lib/types.ts) type:

- `id`, `name`, `date`, `status`, `uploads`, `claims`, `revenue`, `qrCode`, `organizerId`, `qrScans`, `budget`

Aggregates (`uploads`, `claims`, `revenue`, `qrScans`) and `budget` come from the DB view or `events` table when available; otherwise aggregates are `0`. The [Profile](../lib/types.ts) type is used for auth and organizer listing (role, status).

---

## 5. Uploads (completed)

| Layer | Detail |
|-------|--------|
| **Database** | `uploads` table (event_id, file_url, file_type, faces_detected, uploader_name, uploader_email). Storage bucket `event-uploads` (public read, 50 MB limit). RLS: organizers/admins read+delete; anon read for active events; insert via service role only. |
| **Lib** | [lib/uploads-api.ts](../lib/uploads-api.ts): `mapRowToMediaFile`, `insertUploadInSupabase` (Storage + DB), `fetchUploadsByEventId`, `fetchUploadsForEventIds`. |
| **API** | `POST /api/events/[id]/uploads` — multipart upload (guest, no auth). `GET /api/events/[id]/uploads` — list uploads (public). `GET /api/uploads?eventId=...` or `?eventIds=...` — list (auth required, RLS). |
| **UI** | Guest: [app/upload/[eventId]/page.tsx](../app/upload/[eventId]/page.tsx), [app/upload-event-photos/page.tsx](../app/upload-event-photos/page.tsx) (real POST). Organizer: [app/organizer/media/page.tsx](../app/organizer/media/page.tsx). Admin: [app/admin/media/page.tsx](../app/admin/media/page.tsx). |
| **Type** | [MediaFile](../lib/types.ts): id, filename, eventId, eventName, type, url, uploadDate, facesDetected, size, uploader. Uploads will feed the Face Library / faces pipeline when that is wired. |

---

## 6. Future connections

- **Retention & Video Indexing:** Add daily scheduled Inngest job to delete Rekognition collections + `faces` rows after the 30-day event retention window (`CAP-16`), and optional keyframe extraction if video face indexing is needed later.
- **Wallets & Payouts:** Operationalize existing `wallets` and `wallet_transactions` tables with atomic split RPCs and Stripe Connect Express payouts.


---

## 7. High-level flow

```mermaid
flowchart LR
  Client[Browser]
  API[Next.js API routes]
  Supabase[Supabase: Auth, DB, Storage]
  Client --> API
  API --> Supabase
```
