-- Track whether each QR scan came from a guest upload link or a photo-search link.
alter table public.qr_scan_events
  add column if not exists source text not null default 'upload';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'qr_scan_events_source_check'
      and conrelid = 'public.qr_scan_events'::regclass
  ) then
    alter table public.qr_scan_events
      add constraint qr_scan_events_source_check
      check (source in ('upload', 'find_photos'));
  end if;
end
$$;

comment on column public.qr_scan_events.source is
  'Origin of the QR scan: upload for /upload/{event_id} or find_photos for /find-photos?event={event_id}.';

-- Composite indexes to keep time-windowed organizer analytics queries fast.
create index if not exists idx_qr_scan_events_event_scanned_at
  on public.qr_scan_events(event_id, scanned_at desc);

create index if not exists idx_uploads_event_created_at
  on public.uploads(event_id, created_at desc);

create index if not exists idx_claims_event_created_at
  on public.claims(event_id, created_at desc);

create index if not exists idx_payments_event_created_at
  on public.payments(event_id, created_at desc);
