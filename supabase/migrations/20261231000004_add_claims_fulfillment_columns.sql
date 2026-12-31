-- Add paid ZIP fulfillment, revocable download token nonce, archive caching,
-- download metrics, and receipt email idempotency columns to public.claims.

alter table public.claims
  add column if not exists stripe_checkout_session_id text,
  add column if not exists download_token_nonce uuid,
  add column if not exists download_expires_at timestamptz,
  add column if not exists archive_path text,
  add column if not exists archive_size_bytes bigint,
  add column if not exists archive_status text not null default 'none',
  add column if not exists download_count integer not null default 0,
  add column if not exists last_downloaded_at timestamptz,
  add column if not exists fulfillment_email_sent_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'claims_archive_size_bytes_non_negative'
      and conrelid = 'public.claims'::regclass
  ) then
    alter table public.claims
      add constraint claims_archive_size_bytes_non_negative
      check (archive_size_bytes is null or archive_size_bytes >= 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'claims_archive_status_check'
      and conrelid = 'public.claims'::regclass
  ) then
    alter table public.claims
      add constraint claims_archive_status_check
      check (archive_status in ('none', 'building', 'ready', 'failed'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'claims_download_count_non_negative'
      and conrelid = 'public.claims'::regclass
  ) then
    alter table public.claims
      add constraint claims_download_count_non_negative
      check (download_count >= 0);
  end if;
end
$$;

create unique index if not exists idx_claims_stripe_checkout_session_id_unique
  on public.claims(stripe_checkout_session_id)
  where stripe_checkout_session_id is not null and stripe_checkout_session_id <> '';

create index if not exists idx_claims_archive_expiry
  on public.claims(download_expires_at)
  where archive_path is not null;

comment on column public.claims.stripe_checkout_session_id is
  'Stripe Checkout Session ID that paid for this claim.';
comment on column public.claims.download_token_nonce is
  'Per-claim nonce used with DOWNLOAD_TOKEN_SECRET to derive and revoke portable download links.';
comment on column public.claims.download_expires_at is
  'Timestamp after which portable download links and cached ZIP archives expire.';
comment on column public.claims.archive_path is
  'Object key inside the private claim-archives bucket for the cached ZIP archive.';
comment on column public.claims.archive_size_bytes is
  'Size of the cached ZIP archive in bytes.';
comment on column public.claims.archive_status is
  'ZIP archive build state: none, building, ready, or failed.';
comment on column public.claims.download_count is
  'Number of times this paid claim archive has been downloaded.';
comment on column public.claims.last_downloaded_at is
  'Timestamp of the most recent successful archive download.';
comment on column public.claims.fulfillment_email_sent_at is
  'Timestamp when the purchase receipt and download link email was delivered.';
