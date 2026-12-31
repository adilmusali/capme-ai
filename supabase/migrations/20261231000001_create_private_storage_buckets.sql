-- Provision dedicated Supabase Storage buckets for public organizer branding,
-- private watermarked guest previews, and private cached paid ZIP archives.
-- The existing event-uploads bucket remains unchanged until rollout cutover.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'branding-assets',
    'branding-assets',
    true,
    5242880, -- 5 MB
    array['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'event-previews',
    'event-previews',
    false,
    5242880, -- 5 MB
    array['image/webp', 'image/jpeg']
  ),
  (
    'claim-archives',
    'claim-archives',
    false,
    524288000, -- 500 MB
    array['application/zip']
  )
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Allow public reads only for organizer branding logos and avatars.
-- Writes and deletes for all buckets are performed server-side via the service role.
drop policy if exists "Public read for branding-assets bucket" on storage.objects;
create policy "Public read for branding-assets bucket"
  on storage.objects for select
  to public
  using (bucket_id = 'branding-assets');

-- Ensure no public read policies exist on private preview or archive buckets.
drop policy if exists "Public read for event-previews bucket" on storage.objects;
drop policy if exists "Public read for claim-archives bucket" on storage.objects;
