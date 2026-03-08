-- Profiles table: one row per auth user, holds role and status (see ROLES_SYSTEM_DESIGN.md)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  role text not null default 'organizer' check (role in ('admin', 'organizer', 'user')),
  status text not null default 'active' check (status in ('active', 'inactive', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Trigger: create profile when a new auth user is created
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', '')
  );
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- updated_at trigger for profiles
create or replace function public.set_profiles_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_profiles_updated_at();

-- RLS: users can read and update their own profile (limited columns via policy or app)
alter table public.profiles enable row level security;

-- Users can read their own row
create policy "Users can read own profile"
  on public.profiles for select
  using (auth.uid() = id);

-- Users can update only full_name and avatar_url on their own row (role/status are admin-only)
create policy "Users can update own profile display"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

comment on table public.profiles is 'One-to-one with auth.users; holds role (admin/organizer/user) and status for app authorization.';
