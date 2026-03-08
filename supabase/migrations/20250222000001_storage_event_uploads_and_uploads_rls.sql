-- Step 1: Create Storage bucket for event uploads (images and videos).
-- Public read so file_url can be used in <img> / video without signed URLs.
-- Uploads are done server-side (Next.js API with service role), so no client INSERT policy needed.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'event-uploads',
  'event-uploads',
  true,
  52428800,  -- 50 MB
  array['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Step 2: RLS on storage.objects for event-uploads bucket.
-- Public bucket: allow anyone to read (SELECT) so asset URLs work.
-- INSERT/DELETE: only service role (API) will write; no anon/authenticated policy needed.

create policy "Public read for event-uploads bucket"
  on storage.objects for select
  to public
  using (bucket_id = 'event-uploads');

-- Step 3: RLS on public.uploads table.
-- Reads: organizer of the event or admin. Writes: API only (service role bypasses RLS).

alter table public.uploads enable row level security;

-- Organizers can read uploads for their own events; admins can read all.
create policy "Organizers and admins can read uploads"
  on public.uploads for select
  to authenticated
  using (
    exists (
      select 1 from public.events e
      where e.id = uploads.event_id and e.organizer_id = auth.uid()
    )
    or public.is_admin_user()
  );

-- Organizers can delete uploads for their own events; admins can delete any.
create policy "Organizers and admins can delete uploads"
  on public.uploads for delete
  to authenticated
  using (
    exists (
      select 1 from public.events e
      where e.id = uploads.event_id and e.organizer_id = auth.uid()
    )
    or public.is_admin_user()
  );

comment on table public.uploads is 'Event media (photos/videos). File binaries in storage bucket event-uploads; URL and metadata here.';
