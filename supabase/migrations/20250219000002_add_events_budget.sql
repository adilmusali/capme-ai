-- Add budget column to events for tracking planned vs actual (revenue) spend.
alter table public.events
  add column if not exists budget numeric;

comment on column public.events.budget is 'Optional budget for the event; compare with revenue in events_with_aggregates.';

-- Update events_with_aggregates to include budget.
-- Add new column at the end; CREATE OR REPLACE cannot reorder/rename columns.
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
