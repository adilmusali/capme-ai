-- Fix events_with_aggregates view: restore organizer_id, qr_scans_count, budget
-- (were dropped when 20250228000001 recreated the view with new revenue logic).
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
