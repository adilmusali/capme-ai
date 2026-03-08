-- Optional RLS: public read for active events (e.g. future client-side gallery).
--
-- Uploads table security summary:
--   INSERT: no policy for anon/authenticated → service role only (API creates rows with real file_url).
--   SELECT: authenticated (organizer of event or admin) + anon for active events (this migration).
--   DELETE: authenticated (organizer of event or admin) only.
-- Storage event-uploads: SELECT to public (bucket is public); INSERT/DELETE via service role only.

-- Allow anyone to read uploads for active events (public event gallery).
-- Authenticated organizers/admins use "Organizers and admins can read uploads" for all their events.
create policy "Public can read uploads for active events"
  on public.uploads for select
  to anon
  using (
    exists (
      select 1 from public.events e
      where e.id = uploads.event_id and e.status = 'active'
    )
  );

comment on policy "Public can read uploads for active events" on public.uploads is
  'Anonymous read for active-event uploads (e.g. public gallery).';
