-- Add explicit private storage keys, watermarked preview lifecycle state,
-- and file size metadata to public.uploads.

alter table public.uploads
  add column if not exists storage_path text,
  add column if not exists preview_path text,
  add column if not exists preview_status text not null default 'pending',
  add column if not exists file_size_bytes bigint;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'uploads_preview_status_check'
      and conrelid = 'public.uploads'::regclass
  ) then
    alter table public.uploads
      add constraint uploads_preview_status_check
      check (preview_status in ('pending', 'processing', 'ready', 'skipped', 'failed'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'uploads_file_size_bytes_non_negative'
      and conrelid = 'public.uploads'::regclass
  ) then
    alter table public.uploads
      add constraint uploads_file_size_bytes_non_negative
      check (file_size_bytes is null or file_size_bytes >= 0);
  end if;
end
$$;

create index if not exists idx_uploads_event_preview_status
  on public.uploads(event_id, preview_status);

comment on column public.uploads.storage_path is
  'Object key inside the private event-uploads bucket for the original media file.';
comment on column public.uploads.preview_path is
  'Object key inside the private event-previews bucket for the watermarked guest preview image.';
comment on column public.uploads.preview_status is
  'Watermarked preview generation state: pending, processing, ready, skipped, or failed.';
comment on column public.uploads.file_size_bytes is
  'Size of the original uploaded media file in bytes.';
