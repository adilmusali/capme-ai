-- Fix: "Admins can read all profiles" caused infinite recursion (policy selecting from same table).
-- Use a SECURITY DEFINER function to check admin status without triggering RLS recursion.

drop policy if exists "Admins can read all profiles" on public.profiles;

create or replace function public.is_admin_user()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'active'
  );
$$;

create policy "Admins can read all profiles"
  on public.profiles for select
  to authenticated
  using (public.is_admin_user());
