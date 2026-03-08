-- Table: QR scan events for tracking how many times each event's QR code is scanned.
-- Each row represents one scan of an event's upload URL (e.g. /upload/{event_id}).

create table if not exists public.qr_scan_events (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  scanned_at timestamptz not null default now()
);

create index if not exists idx_qr_scan_events_event_id on public.qr_scan_events(event_id);

comment on table public.qr_scan_events is 'Tracks each QR code scan for event upload URLs; used for analytics.';

-- Update events_with_aggregates to include QR scans count.
-- Must add new columns at the end; CREATE OR REPLACE cannot reorder/rename columns.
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
  coalesce(q.qr_scans_count, 0)::int as qr_scans_count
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
  select c2.event_id, sum(p.amount) as revenue
  from public.claims c2
  join public.payments p on p.claim_id = c2.id
  group by c2.event_id
) r on r.event_id = e.id
left join (
  select event_id, count(*) as qr_scans_count
  from public.qr_scan_events
  group by event_id
) q on q.event_id = e.id;
