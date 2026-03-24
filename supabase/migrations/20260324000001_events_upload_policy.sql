-- Guest upload policy on events: expiry, max files, optional passcode (hash only), link toggle.
alter table public.events
  add column if not exists upload_expires_at timestamptz,
  add column if not exists upload_max_files_total integer,
  add column if not exists upload_passcode_hash text,
  add column if not exists upload_links_enabled boolean not null default true;

comment on column public.events.upload_expires_at is 'When set, guest uploads are rejected after this instant (UTC).';
comment on column public.events.upload_max_files_total is 'When set, maximum number of rows in public.uploads for this event.';
comment on column public.events.upload_passcode_hash is 'Hash of optional guest upload passcode; never return to clients. Verify server-side only.';
comment on column public.events.upload_links_enabled is 'When false, guest upload endpoints reject new uploads.';

-- Expose policy fields for reads via the aggregates view; omit hash (use boolean only).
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
  e.budget,
  e.upload_expires_at,
  e.upload_max_files_total,
  e.upload_links_enabled,
  (e.upload_passcode_hash is not null) as upload_passcode_required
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

comment on view public.events_with_aggregates is 'Events with aggregates plus guest upload policy (expiry, max files, links enabled, passcode required flag — not the hash).';

alter view public.events_with_aggregates set (security_invoker = true);
