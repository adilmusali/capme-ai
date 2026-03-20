-- Wallet hardening: wallet_kind, idempotency, constraints, indexes, updated_at trigger
-- This migration is additive / idempotent where possible.

-- 1) wallets: add wallet_kind and strengthen uniqueness
alter table public.wallets
  add column if not exists wallet_kind text not null default 'user';

do $$
begin
  -- Add/ensure check constraint for wallet_kind without failing if it already exists.
  if not exists (
    select 1
    from pg_constraint
    where conname = 'wallets_wallet_kind_check'
      and conrelid = 'public.wallets'::regclass
  ) then
    alter table public.wallets
      add constraint wallets_wallet_kind_check
      check (wallet_kind in ('user', 'organizer'));
  end if;
end
$$;

-- Prevent negative balances (MVP invariant; relax later only if you explicitly want overdrafts)
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'wallets_current_balance_nonnegative'
      and conrelid = 'public.wallets'::regclass
  ) then
    alter table public.wallets
      add constraint wallets_current_balance_nonnegative
      check (current_balance >= 0);
  end if;
end
$$;

-- Replace old uniqueness (user_id,currency) with (user_id,currency,wallet_kind)
drop index if exists public.wallets_user_currency_idx;
create unique index if not exists wallets_user_currency_kind_idx
  on public.wallets (user_id, currency, wallet_kind);

-- 2) wallets: updated_at trigger
create or replace function public.set_wallets_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists wallets_updated_at on public.wallets;
create trigger wallets_updated_at
  before update on public.wallets
  for each row execute function public.set_wallets_updated_at();

-- 3) wallet_transactions: idempotency + constraints/indexes
alter table public.wallet_transactions
  add column if not exists idempotency_key text;

-- Backfill for any existing rows (best-effort, deterministic)
update public.wallet_transactions
set idempotency_key = coalesce(event_id, external_payment_id, id::text)
where idempotency_key is null;

alter table public.wallet_transactions
  alter column idempotency_key set not null;

-- Prevent accidental zero-value ledger entries
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'wallet_transactions_amount_nonzero'
      and conrelid = 'public.wallet_transactions'::regclass
  ) then
    alter table public.wallet_transactions
      add constraint wallet_transactions_amount_nonzero
      check (amount <> 0);
  end if;
end
$$;

-- Snapshot consistency: only enforce when snapshots are present (we’ll make them NOT NULL after RPC function is live)
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'wallet_transactions_balance_snapshot_consistent'
      and conrelid = 'public.wallet_transactions'::regclass
  ) then
    alter table public.wallet_transactions
      add constraint wallet_transactions_balance_snapshot_consistent
      check (
        balance_before is null
        or balance_after is null
        or balance_after = balance_before + amount
      );
  end if;
end
$$;

-- Idempotency: one logical transaction per wallet per key
create unique index if not exists wallet_transactions_wallet_id_idempotency_key_uidx
  on public.wallet_transactions (wallet_id, idempotency_key);

-- Common query patterns
create index if not exists wallet_transactions_wallet_id_id_desc_idx
  on public.wallet_transactions (wallet_id, id desc);

