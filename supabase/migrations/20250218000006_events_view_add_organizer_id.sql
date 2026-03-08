-- Expose organizer_id in the view so organizer-scoped queries can filter.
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
  e.organizer_id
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
) r on r.event_id = e.id;
