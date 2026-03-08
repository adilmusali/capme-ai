-- Store Stripe Customer ID on profiles for saved payment methods and subscriptions.
alter table public.profiles
  add column if not exists stripe_customer_id text;

create unique index if not exists idx_profiles_stripe_customer_id
  on public.profiles(stripe_customer_id)
  where stripe_customer_id is not null and stripe_customer_id != '';

comment on column public.profiles.stripe_customer_id is 'Stripe Customer ID for saved payment methods and billing. Set by server when first creating a Stripe Customer.';
