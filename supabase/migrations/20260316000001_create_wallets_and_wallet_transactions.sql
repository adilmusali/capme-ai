-- Create wallets table: single in-app balance per user
create table if not exists public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  currency text not null,
  current_balance bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ensure each user has at most one wallet per currency (for now likely one)
create unique index if not exists wallets_user_currency_idx
  on public.wallets (user_id, currency);

-- Create wallet_transactions table: all changes to wallet balances
create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.wallets (id) on delete cascade,
  type text not null check (type in ('topup', 'spend', 'refund', 'adjustment')),
  amount bigint not null,
  balance_before bigint,
  balance_after bigint,
  source text not null default 'payment_provider'
    check (source in ('payment_provider', 'wallet', 'admin')),
  external_payment_id text,
  order_id text,
  event_id text,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists wallet_transactions_wallet_id_created_at_idx
  on public.wallet_transactions (wallet_id, created_at desc);

