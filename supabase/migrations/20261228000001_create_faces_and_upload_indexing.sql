-- Add background face-indexing lifecycle columns to public.uploads and create
-- the public.faces table for AWS Rekognition face detections with strict RLS.

-- Track background face-indexing progress on each uploaded media row.
alter table public.uploads
  add column if not exists indexing_status text not null default 'pending',
  add column if not exists indexed_at timestamptz,
  add column if not exists indexing_error text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'uploads_indexing_status_check'
      and conrelid = 'public.uploads'::regclass
  ) then
    alter table public.uploads
      add constraint uploads_indexing_status_check
      check (indexing_status in ('pending', 'processing', 'indexed', 'skipped', 'failed'));
  end if;
end
$$;

-- Backfill existing video uploads as skipped and rows that already have face IDs as indexed.
update public.uploads
set indexing_status = case
  when lower(coalesce(file_type, '')) like 'video%' then 'skipped'
  else 'indexed'
end
where indexing_status = 'pending'
  and (
    lower(coalesce(file_type, '')) like 'video%'
    or cardinality(faces_detected) > 0
  );

create index if not exists idx_uploads_event_indexing_status
  on public.uploads(event_id, indexing_status);

comment on column public.uploads.indexing_status is
  'Background face-indexing state: pending, processing, indexed, skipped, or failed.';
comment on column public.uploads.indexed_at is
  'Timestamp when face indexing completed for this upload.';
comment on column public.uploads.indexing_error is
  'Sanitized summary of the most recent face-indexing failure, if any.';

-- Store individual face detections indexed in AWS Rekognition per event collection.
create table if not exists public.faces (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  upload_id uuid not null references public.uploads(id) on delete cascade,
  rekognition_collection_id text not null check (btrim(rekognition_collection_id) <> ''),
  rekognition_face_id text not null check (btrim(rekognition_face_id) <> ''),
  rekognition_image_id text,
  bounding_box jsonb not null default '{"width":0,"height":0,"left":0,"top":0}'::jsonb
    check (jsonb_typeof(bounding_box) = 'object'),
  confidence numeric(6, 3) not null check (confidence >= 0 and confidence <= 100),
  created_at timestamptz not null default now(),
  constraint faces_event_rekognition_face_unique unique (event_id, rekognition_face_id)
);

comment on table public.faces is
  'Individual face detections indexed in AWS Rekognition, scoped per event collection.';

create index if not exists idx_faces_event_id on public.faces(event_id);
create index if not exists idx_faces_upload_id on public.faces(upload_id);
create index if not exists idx_faces_rekognition_face_id on public.faces(rekognition_face_id);

-- Enforce strict row-level security: anonymous visitors cannot read or write faces,
-- and authenticated users can only read faces for events they own (or all if admin).
-- All writes occur exclusively through server-side background jobs using the service role.
alter table public.faces enable row level security;

revoke all on public.faces from anon;
revoke insert, update, delete on public.faces from authenticated;
grant select on public.faces to authenticated;

drop policy if exists "Organizers and admins can read faces" on public.faces;
create policy "Organizers and admins can read faces"
  on public.faces for select
  to authenticated
  using (
    public.is_admin_user()
    or exists (
      select 1 from public.events e
      where e.id = faces.event_id
        and e.organizer_id = auth.uid()
    )
  );
