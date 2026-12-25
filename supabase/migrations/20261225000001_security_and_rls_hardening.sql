-- Step 1: Database Security & Access Rules
-- What this file fixes:
--   1. Stops regular users from making themselves admin or changing their own account status
--   2. Locks down wallets and wallet_transactions so users can only see their own wallet
--   3. Moves upload passcodes into a private server-only table
--   4. Hides uploaded photo rows and private event fields (like budget/drafts) from anonymous visitors
--   5. Adds safe helper functions so guest pages can still load public events and photo counts
--   6. Enforces event upload limits safely even if many guests upload at the exact same time
--   7. Lets admins see subscription payments and prevents duplicate Stripe payment rows

-- ============================================================================
-- 1. Profiles: Stop users from editing protected fields & let admins edit users
-- ============================================================================

-- Block anonymous visitors from editing profiles.
-- For logged-in users, only allow editing these columns (never id, created_at, or stripe_customer_id).
revoke update on public.profiles from anon, authenticated;
grant update (email, full_name, avatar_url, role, status, updated_at) on public.profiles to authenticated;

-- Active users can edit their own profile row
drop policy if exists "Users can update own profile display" on public.profiles;
create policy "Users can update own profile display"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id and status = 'active')
  with check (auth.uid() = id and status = 'active');

-- Active admins can edit any user's profile row
drop policy if exists "Admins can update all profiles" on public.profiles;
create policy "Admins can update all profiles"
  on public.profiles for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- Extra safety check that runs before any profile row is saved
create or replace function public.enforce_profiles_update_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  -- Backend server code and database admins can update anything
  if jwt_role = 'service_role'
     or current_user in ('postgres', 'supabase_admin', 'service_role') then
    return new;
  end if;

  -- Only backend server code is allowed to change stripe_customer_id
  if new.stripe_customer_id is distinct from old.stripe_customer_id then
    raise exception 'Modifying stripe_customer_id is forbidden' using errcode = '42501';
  end if;

  if public.is_admin_user() then
    -- Stop admins from accidentally removing their own admin role or suspending themselves
    if old.id = auth.uid()
       and (new.role is distinct from old.role or new.status is distinct from old.status) then
      raise exception 'Admins cannot change their own role or status' using errcode = '42501';
    end if;
    return new;
  end if;

  -- Suspended or inactive accounts cannot edit their profile
  if old.status <> 'active' then
    raise exception 'Inactive or suspended accounts cannot update profiles' using errcode = '42501';
  end if;

  -- Regular users can only edit their name and avatar (not role, status, or email)
  if new.role is distinct from old.role
     or new.status is distinct from old.status
     or new.email is distinct from old.email then
    raise exception 'Cannot modify restricted profile columns' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_enforce_update_guard on public.profiles;
create trigger profiles_enforce_update_guard
  before update on public.profiles
  for each row execute function public.enforce_profiles_update_guard();

-- ============================================================================
-- 2. Wallets: Turn on access rules & link each wallet to a real user
-- ============================================================================

-- Clean up any old test wallets whose user no longer exists
delete from public.wallets w
where not exists (
  select 1 from auth.users u where u.id = w.user_id
);

-- Make sure every wallet belongs to a real user (and deletes if the user is deleted)
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'wallets_user_id_fkey'
      and conrelid = 'public.wallets'::regclass
  ) then
    alter table public.wallets
      add constraint wallets_user_id_fkey
      foreign key (user_id) references auth.users(id) on delete cascade;
  end if;
end
$$;

-- Turn on row-level security for both wallet tables
alter table public.wallets enable row level security;
alter table public.wallet_transactions enable row level security;

-- Block anonymous visitors completely, and stop browsers from changing wallet balances directly
revoke all on public.wallets, public.wallet_transactions from anon;
revoke insert, update, delete on public.wallets, public.wallet_transactions from authenticated;

-- Logged-in users can only view their own wallet (admins can view all)
drop policy if exists "Users and admins can read wallets" on public.wallets;
create policy "Users and admins can read wallets"
  on public.wallets for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin_user());

-- Logged-in users can only view transactions from their own wallet (admins can view all)
drop policy if exists "Users and admins can read wallet transactions" on public.wallet_transactions;
create policy "Users and admins can read wallet transactions"
  on public.wallet_transactions for select
  to authenticated
  using (
    public.is_admin_user()
    or exists (
      select 1 from public.wallets w
      where w.id = wallet_transactions.wallet_id
        and w.user_id = auth.uid()
    )
  );

-- ============================================================================
-- 3. Upload Passcodes: Move passcode hashes to a private server-only table
-- ============================================================================

-- Private table just for hashed upload passcodes (nobody from the browser can read or write it)
create table if not exists public.event_upload_secrets (
  event_id uuid primary key references public.events(id) on delete cascade,
  passcode_hash text not null,
  updated_at timestamptz not null default now()
);

alter table public.event_upload_secrets enable row level security;
revoke all on public.event_upload_secrets from anon, authenticated;

comment on table public.event_upload_secrets is
  'Private server-only table storing hashed upload passcodes.';

-- Simple true/false flag on events so the app knows if a passcode is needed without seeing the hash
alter table public.events
  add column if not exists upload_passcode_required boolean not null default false;

comment on column public.events.upload_passcode_required is
  'True if this event requires a passcode to upload photos.';

-- Copy any existing passcode hashes into the new private table before removing the old column
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'events'
      and column_name = 'upload_passcode_hash'
  ) then
    insert into public.event_upload_secrets (event_id, passcode_hash, updated_at)
    select id, upload_passcode_hash, now()
    from public.events
    where upload_passcode_hash is not null and upload_passcode_hash <> ''
    on conflict (event_id) do update set
      passcode_hash = excluded.passcode_hash,
      updated_at = now();

    update public.events
    set upload_passcode_required = (
      upload_passcode_hash is not null and upload_passcode_hash <> ''
    );
  end if;
end
$$;

-- Automatically set upload_passcode_required to true/false whenever a passcode is added or removed
create or replace function public.sync_event_upload_passcode_required()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    update public.events
    set upload_passcode_required = false
    where id = old.event_id;
    return old;
  end if;

  update public.events
  set upload_passcode_required = true
  where id = new.event_id;
  return new;
end;
$$;

drop trigger if exists event_upload_secrets_sync_flag on public.event_upload_secrets;
create trigger event_upload_secrets_sync_flag
  after insert or update or delete on public.event_upload_secrets
  for each row execute function public.sync_event_upload_passcode_required();

-- Update the events summary view to use the new true/false flag before deleting the old hash column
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
  e.upload_passcode_required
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

comment on view public.events_with_aggregates is
  'Events with counts and totals (passcode hashes are kept in event_upload_secrets).';

alter view public.events_with_aggregates set (security_invoker = true);

-- Remove the old passcode hash column from events now that it lives in event_upload_secrets
alter table public.events
  drop column if exists upload_passcode_hash;

-- ============================================================================
-- 4. Uploads & Events: Hide guest emails, photo URLs, drafts, and budgets from guests
-- ============================================================================

-- Stop anonymous visitors from reading uploaded photo rows (hides guest emails and raw photo links)
drop policy if exists "Public can read uploads for active events" on public.uploads;
revoke all on public.uploads from anon;

-- Anonymous visitors can only see active or completed events (not drafts)
drop policy if exists "Anyone can read events" on public.events;

drop policy if exists "Anon can read public events" on public.events;
create policy "Anon can read public events"
  on public.events for select
  to anon
  using (status in ('active', 'completed'));

-- Anonymous visitors can only read safe public event columns (never budget or organizer_id)
revoke select on public.events from anon;
grant select (
  id,
  name,
  date,
  status,
  qr_code_url,
  upload_expires_at,
  upload_max_files_total,
  upload_links_enabled,
  upload_passcode_required,
  created_at,
  updated_at
) on public.events to anon;

-- Logged-in users can see public events, their own events (even drafts), or all events if admin
drop policy if exists "Authenticated can read accessible events" on public.events;
create policy "Authenticated can read accessible events"
  on public.events for select
  to authenticated
  using (
    status in ('active', 'completed')
    or organizer_id = auth.uid()
    or public.is_admin_user()
  );

-- Active admins can edit any event directly
drop policy if exists "Admins can update all events" on public.events;
create policy "Admins can update all events"
  on public.events for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- ============================================================================
-- 5. Safe Public Event Functions (for guest pages)
-- ============================================================================

-- Returns a page of public events with their photo count, without exposing private fields or photo rows
create or replace function public.get_public_events(
  p_limit int default 100,
  p_offset int default 0
)
returns table (
  id uuid,
  name text,
  date text,
  status text,
  qr_code_url text,
  uploads_count int,
  upload_expires_at timestamptz,
  upload_max_files_total int,
  upload_links_enabled boolean,
  upload_passcode_required boolean
)
language sql
security definer
set search_path = public
stable
as $$
  select
    e.id,
    e.name,
    e.date,
    e.status,
    e.qr_code_url,
    coalesce(u.uploads_count, 0)::int as uploads_count,
    e.upload_expires_at,
    e.upload_max_files_total,
    e.upload_links_enabled,
    e.upload_passcode_required
  from public.events e
  left join (
    select event_id, count(*) as uploads_count
    from public.uploads
    group by event_id
  ) u on u.event_id = e.id
  where e.status in ('active', 'completed')
  order by e.date desc
  limit least(greatest(coalesce(p_limit, 100), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- Returns one public event by id with its photo count (returns nothing if draft or missing)
create or replace function public.get_public_event(p_event_id uuid)
returns table (
  id uuid,
  name text,
  date text,
  status text,
  qr_code_url text,
  uploads_count int,
  upload_expires_at timestamptz,
  upload_max_files_total int,
  upload_links_enabled boolean,
  upload_passcode_required boolean
)
language sql
security definer
set search_path = public
stable
as $$
  select
    e.id,
    e.name,
    e.date,
    e.status,
    e.qr_code_url,
    (select count(*)::int from public.uploads u where u.event_id = e.id) as uploads_count,
    e.upload_expires_at,
    e.upload_max_files_total,
    e.upload_links_enabled,
    e.upload_passcode_required
  from public.events e
  where e.id = p_event_id
    and e.status in ('active', 'completed')
  limit 1;
$$;

-- Allow both guests and logged-in users to call these two safe read functions
revoke all on function public.get_public_events(int, int) from public;
grant execute on function public.get_public_events(int, int) to anon, authenticated;

revoke all on function public.get_public_event(uuid) from public;
grant execute on function public.get_public_event(uuid) to anon, authenticated;

-- ============================================================================
-- 6. Upload Limit Check (stops concurrent uploads from going over the max limit)
-- ============================================================================

create or replace function public.enforce_event_upload_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event record;
  v_current_count int;
begin
  -- Lock this event row briefly so two simultaneous uploads are checked one at a time
  select
    upload_links_enabled,
    upload_expires_at,
    upload_max_files_total
  into v_event
  from public.events
  where id = new.event_id
  for update;

  if not found then
    raise exception 'event_not_found' using errcode = '23503';
  end if;

  if v_event.upload_links_enabled is false then
    raise exception 'upload_disabled' using errcode = '23514';
  end if;

  if v_event.upload_expires_at is not null and now() > v_event.upload_expires_at then
    raise exception 'upload_expired' using errcode = '23514';
  end if;

  if v_event.upload_max_files_total is not null then
    select count(*)::int
    into v_current_count
    from public.uploads
    where event_id = new.event_id;

    if v_current_count >= v_event.upload_max_files_total then
      raise exception 'upload_limit_reached' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists uploads_enforce_event_upload_limit on public.uploads;
create trigger uploads_enforce_event_upload_limit
  before insert on public.uploads
  for each row execute function public.enforce_event_upload_limit();

-- ============================================================================
-- 7. Payments: Let admins view subscriptions & prevent duplicate Stripe rows
-- ============================================================================

-- Admins can view all payments (including subscriptions without an event_id);
-- Organizers can still only view payments for their own events
drop policy if exists "Organizers and admins can read payments" on public.payments;
create policy "Organizers and admins can read payments"
  on public.payments for select
  to authenticated
  using (
    public.is_admin_user()
    or (
      event_id is not null
      and exists (
        select 1 from public.events e
        where e.id = payments.event_id and e.organizer_id = auth.uid()
      )
    )
  );

-- Stop the same Stripe checkout session from being saved twice if a webhook retries
create unique index if not exists idx_payments_stripe_id_unique
  on public.payments(stripe_id)
  where stripe_id is not null and stripe_id != '';
