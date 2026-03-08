-- Step 1.1: Harden payments schema for Stripe (type, Stripe IDs, status enum, event_id, indexes).
-- Aligns with one-time payments, subscriptions, refunds, and stored payment methods.

-- Payment status enum (aligned with Stripe / normalized app statuses)
do $$ begin
  create type public.payment_status as enum (
    'pending',
    'requires_payment_method',
    'processing',
    'succeeded',
    'canceled',
    'failed',
    'refunded'
  );
exception
  when duplicate_object then null;
end $$;

-- Payment type enum
do $$ begin
  create type public.payment_type as enum (
    'one_time',
    'subscription'
  );
exception
  when duplicate_object then null;
end $$;

-- Add new columns to payments (nullable so existing rows stay valid)
alter table public.payments
  add column if not exists payment_type public.payment_type not null default 'one_time',
  add column if not exists event_id uuid references public.events(id) on delete cascade,
  add column if not exists stripe_payment_intent_id text,
  add column if not exists stripe_charge_id text,
  add column if not exists stripe_subscription_id text,
  add column if not exists stripe_customer_id text,
  add column if not exists currency text not null default 'usd',
  add column if not exists user_email text;

-- Backfill event_id from claim for existing rows
update public.payments p
set event_id = c.event_id
from public.claims c
where p.claim_id = c.id and p.event_id is null;

-- Make claim_id nullable for subscription payments not tied to a claim
alter table public.payments
  alter column claim_id drop not null;

-- Normalize existing status text into new enum column (add status_new, backfill, drop old, rename)
-- Drop view first because it depends on payments.status
drop view if exists public.events_with_aggregates;

alter table public.payments add column if not exists status_new public.payment_status;

update public.payments
set status_new = case
  when lower(coalesce(status::text, '')) in ('succeeded', 'paid') then 'succeeded'::public.payment_status
  when lower(coalesce(status::text, '')) = 'refunded' then 'refunded'::public.payment_status
  when lower(coalesce(status::text, '')) in ('canceled', 'cancelled') then 'canceled'::public.payment_status
  when lower(coalesce(status::text, '')) = 'failed' then 'failed'::public.payment_status
  when lower(coalesce(status::text, '')) = 'processing' then 'processing'::public.payment_status
  when lower(coalesce(status::text, '')) = 'requires_payment_method' then 'requires_payment_method'::public.payment_status
  else 'pending'::public.payment_status
end
where status_new is null;

alter table public.payments drop column if exists status;
alter table public.payments rename column status_new to status;
alter table public.payments alter column status set not null;
alter table public.payments alter column status set default 'pending'::public.payment_status;

-- Indexes for payments
create index if not exists idx_payments_event_id on public.payments(event_id);
create index if not exists idx_payments_created_at on public.payments(created_at);
create index if not exists idx_payments_status on public.payments(status);
create unique index if not exists idx_payments_stripe_payment_intent on public.payments(stripe_payment_intent_id) where stripe_payment_intent_id is not null and stripe_payment_intent_id != '';
create unique index if not exists idx_payments_stripe_charge on public.payments(stripe_charge_id) where stripe_charge_id is not null and stripe_charge_id != '';
create index if not exists idx_payments_stripe_customer on public.payments(stripe_customer_id) where stripe_customer_id is not null and stripe_customer_id != '';
create index if not exists idx_payments_stripe_subscription on public.payments(stripe_subscription_id) where stripe_subscription_id is not null and stripe_subscription_id != '';

comment on table public.payments is 'Payments from Stripe; links to claims (one-time) or standalone (e.g. subscriptions). Revenue uses status = succeeded only.';

-- Recreate events_with_aggregates: revenue from succeeded payments only (payments.event_id);
-- preserve organizer_id, qr_scans_count, budget from prior migrations.
create or replace view public.events_with_aggregates as
select
  e.id,
  e.name,
  e.date,
  e.status,
  e.qr_code_url,
  coalesce(u.uploads_count, 0)::int as uploads_count,
  coalesce(c.claims_count, 0)::int as claims_count,
  coalesce(r.revenue, 0)::numeric as revenue,
  e.organizer_id,
  coalesce(q.qr_scans_count, 0)::int as qr_scans_count,
  e.budget
from public.events e
left join (
  select event_id, count(*) as uploads_count
  from public.uploads
  group by event_id
) u on u.event_id = e.id
left join (
  select event_id, count(*) as claims_count
  from public.claims
  group by event_id
) c on c.event_id = e.id
left join (
  select event_id, sum(amount) as revenue
  from public.payments
  where status = 'succeeded' and event_id is not null
  group by event_id
) r on r.event_id = e.id
left join (
  select event_id, count(*) as qr_scans_count
  from public.qr_scan_events
  group by event_id
) q on q.event_id = e.id;

comment on view public.events_with_aggregates is 'Events with aggregated uploads count, claims count, revenue from succeeded payments, qr_scans_count, organizer_id, budget.';
