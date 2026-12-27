-- Per-user branding, watermark, and notification preferences.

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  brand_color text not null default '#2563eb',
  logo_url text,
  watermark_enabled boolean not null default true,
  watermark_text text not null default '© Capme.ai',
  watermark_opacity integer not null default 30 check (watermark_opacity >= 10 and watermark_opacity <= 90),
  notify_new_uploads boolean not null default true,
  notify_new_claims boolean not null default true,
  notify_new_users boolean not null default true,
  notify_system_alerts boolean not null default true,
  updated_at timestamptz not null default now()
);

comment on table public.user_settings is
  'Stores branding, watermark, and notification preferences per authenticated user.';

alter table public.user_settings enable row level security;

revoke all on public.user_settings from anon;
grant select, insert, update on public.user_settings to authenticated;

drop policy if exists "Users can read own settings" on public.user_settings;
create policy "Users can read own settings"
  on public.user_settings for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own settings" on public.user_settings;
create policy "Users can insert own settings"
  on public.user_settings for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own settings" on public.user_settings;
create policy "Users can update own settings"
  on public.user_settings for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
