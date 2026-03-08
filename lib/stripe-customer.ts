import type { SupabaseClient } from '@supabase/supabase-js';
import type Stripe from 'stripe';
import { getStripe } from '@/lib/stripe';
import { createServiceRoleClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase';

/**
 * Get or create a Stripe Customer for the given profile.
 * Reads profile.stripe_customer_id; if missing, creates a Stripe Customer, saves id to profile, returns it.
 * Uses service role to update profile (stripe_customer_id is server-managed).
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
    if (process.env.NODE_ENV === 'development') {
      console.warn('getOrCreateStripeCustomer fetch profile error:', fetchError.message);
    }
    throw new Error('Profile lookup failed');
  }

  const existingId = (profile as { stripe_customer_id?: string | null } | null)?.stripe_customer_id?.trim();
  if (existingId) {
    return existingId;
  }

  const customer = await stripeClient.customers.create({
    email: email ?? undefined,
    metadata: { supabase_user_id: profileId },
  });

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ stripe_customer_id: customer.id })
    .eq('id', profileId);

  if (updateError) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('getOrCreateStripeCustomer update profile error:', updateError.message);
    }
    throw new Error('Failed to save Stripe customer id');
  }

  return customer.id;
}

/**
 * Get Stripe Customer ID for a profile if it exists (no creation).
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

  const id = (data as { stripe_customer_id?: string | null } | null)?.stripe_customer_id?.trim();
  return id ?? null;
}
