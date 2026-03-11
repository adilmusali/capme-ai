-- Enable RLS for tables exposed to PostgREST and add minimal policies.
-- Goals:
-- - Claims/payments/qr_scan_events: only organizers (own events) and admins can read.
-- - Claims: organizers/admins can update (e.g. claim status).
-- - qr_scan_events: public can INSERT scans (no auth), but cannot read scan rows directly.

-- claims
alter table public.claims enable row level security;

drop policy if exists "Organizers and admins can read claims" on public.claims;
create policy "Organizers and admins can read claims"
  on public.claims for select
  to authenticated
  using (
    exists (
      select 1 from public.events e
      where e.id = claims.event_id and e.organizer_id = auth.uid()
    )
    or public.is_admin_user()
  );

drop policy if exists "Organizers and admins can update claims" on public.claims;
create policy "Organizers and admins can update claims"
  on public.claims for update
  to authenticated
  using (
    exists (
      select 1 from public.events e
      where e.id = claims.event_id and e.organizer_id = auth.uid()
    )
    or public.is_admin_user()
  )
  with check (
    exists (
      select 1 from public.events e
      where e.id = claims.event_id and e.organizer_id = auth.uid()
    )
    or public.is_admin_user()
  );

-- payments
alter table public.payments enable row level security;

drop policy if exists "Organizers and admins can read payments" on public.payments;
create policy "Organizers and admins can read payments"
  on public.payments for select
  to authenticated
  using (
    event_id is not null
    and (
      exists (
        select 1 from public.events e
        where e.id = payments.event_id and e.organizer_id = auth.uid()
      )
      or public.is_admin_user()
    )
  );

-- qr_scan_events
alter table public.qr_scan_events enable row level security;

drop policy if exists "Public can insert qr scan events" on public.qr_scan_events;
create policy "Public can insert qr scan events"
  on public.qr_scan_events for insert
  to public
  with check (
    exists (
      select 1 from public.events e
      where e.id = qr_scan_events.event_id
    )
  );

drop policy if exists "Organizers and admins can read qr scan events" on public.qr_scan_events;
create policy "Organizers and admins can read qr scan events"
  on public.qr_scan_events for select
  to authenticated
  using (
    exists (
      select 1 from public.events e
      where e.id = qr_scan_events.event_id and e.organizer_id = auth.uid()
    )
    or public.is_admin_user()
  );

