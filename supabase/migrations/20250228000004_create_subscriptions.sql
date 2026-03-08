-- Subscriptions table: one row per Stripe subscription, linked to profile (user).
-- Synced from Stripe via webhooks (customer.subscription.created/updated/deleted).

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  stripe_subscription_id text not null,
  stripe_price_id text,
  stripe_customer_id text,
  status text not null default 'active',
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(stripe_subscription_id)
);

create index if not exists idx_subscriptions_user_id on public.subscriptions(user_id);
create index if not exists idx_subscriptions_stripe_subscription_id on public.subscriptions(stripe_subscription_id);
create index if not exists idx_subscriptions_status on public.subscriptions(status);

comment on table public.subscriptions is 'Stripe subscriptions per user; synced via webhooks.';

-- RLS: users can read their own subscriptions only.
alter table public.subscriptions enable row level security;

create policy "Users can read own subscriptions"
  on public.subscriptions for select
  using (auth.uid() = user_id);

-- Inserts/updates/deletes are done by webhooks using service role (bypasses RLS).
