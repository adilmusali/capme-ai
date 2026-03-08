-- Minimal tables for event aggregates (uploads count, claims count, revenue).
-- Full columns can be added later; these support the events_with_aggregates view.

create table if not exists public.uploads (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  file_url text not null,
  file_type text not null default 'image',
  faces_detected text[] not null default '{}',
  uploader_name text,
  uploader_email text,
  created_at timestamptz not null default now()
);

create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  selfie_url text not null,
  matched_media_ids text[] not null default '{}',
  payment_status text not null default 'pending',
  download_url text,
  user_email text,
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.claims(id) on delete cascade,
  amount numeric not null default 0,
  stripe_id text not null default '',
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

-- Indexes for aggregate queries
create index if not exists idx_uploads_event_id on public.uploads(event_id);
create index if not exists idx_claims_event_id on public.claims(event_id);
create index if not exists idx_payments_claim_id on public.payments(claim_id);
