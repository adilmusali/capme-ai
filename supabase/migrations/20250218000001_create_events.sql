-- Events table: single source of truth for organizer/guest flows.
-- id is uuid so upload URLs are stable and unique.
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  date text not null,
  qr_code_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- updated_at trigger
create or replace function public.set_events_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger events_updated_at
  before update on public.events
  for each row execute function public.set_events_updated_at();

-- Set qr_code_url from id on insert (upload path)
create or replace function public.set_events_qr_code_url()
returns trigger as $$
begin
  if new.qr_code_url = '' then
    new.qr_code_url := '/upload/' || new.id::text;
  end if;
  return new;
end;
$$ language plpgsql;

create trigger events_set_qr_code_url
  before insert on public.events
  for each row execute function public.set_events_qr_code_url();

-- RLS: allow public read (guest upload/find-photos); allow authenticated insert/update.
alter table public.events enable row level security;

create policy "Anyone can read events"
  on public.events for select
  using (true);

create policy "Authenticated users can insert events"
  on public.events for insert
  to authenticated
  with check (true);

create policy "Authenticated users can update events"
  on public.events for update
  to authenticated
  using (true)
  with check (true);

comment on table public.events is 'Events for photo upload and find-photos flows; single source of truth.';
