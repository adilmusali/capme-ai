import type { SupabaseClient } from '@supabase/supabase-js';
import type Stripe from 'stripe';
import { getStripe } from '@/lib/stripe';
import { logger } from '@/lib/logger';
import { createServiceRoleClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase';

/**
 * Returns the user's Stripe Customer ID, creating one safely if needed.
 * Uses a Stripe idempotency key and a conditional database update so simultaneous
 * requests cannot create duplicate Stripe customers or overwrite each other.
 */
export async function getOrCreateStripeCustomer(
  profileId: string,
  email: string | null,
  stripe?: Stripe
): Promise<string> {
  const stripeClient = stripe ?? getStripe();
  const supabase = createServiceRoleClient();

  const { data: profile, error: fetchError } = await supabase
    .from('profiles')
    .select('stripe_customer_id')
    .eq('id', profileId)
    .single();

  if (fetchError && fetchError.code !== 'PGRST116') {
    logger.warn('getOrCreateStripeCustomer fetch profile error', {
      userId: profileId,
      error: fetchError.message,
    });
    throw new Error('Profile lookup failed');
  }

  const existingId = profile?.stripe_customer_id?.trim();
  if (existingId) {
    return existingId;
  }

  const customer = await stripeClient.customers.create(
    {
      email: email ?? undefined,
      metadata: { supabase_user_id: profileId },
    },
    { idempotencyKey: `customer:create:${profileId}` }
  );

  // Only write stripe_customer_id if it is still null (prevents concurrent overwrites)
  const { data: updated, error: updateError } = await supabase
    .from('profiles')
    .update({ stripe_customer_id: customer.id })
    .eq('id', profileId)
    .is('stripe_customer_id', null)
    .select('stripe_customer_id')
    .maybeSingle();

  if (updateError) {
    logger.warn('getOrCreateStripeCustomer update profile error', {
      userId: profileId,
      error: updateError.message,
    });
    throw new Error('Failed to save Stripe customer id');
  }

  if (updated?.stripe_customer_id) {
    return updated.stripe_customer_id;
  }

  // Another concurrent request wrote the ID first; return the saved winner
  const winnerId = await getStripeCustomerId(profileId, supabase);
  if (winnerId) {
    return winnerId;
  }

  throw new Error('Failed to resolve Stripe customer id');
}

/**
 * Returns the stored Stripe Customer ID for a profile without creating a new one.
 */
export async function getStripeCustomerId(
  profileId: string,
  client?: SupabaseClient<Database>
): Promise<string | null> {
  const db = client ?? createServiceRoleClient();
  const { data } = await db
    .from('profiles')
    .select('stripe_customer_id')
    .eq('id', profileId)
    .single();

  const id = data?.stripe_customer_id?.trim();
  return id || null;
}
