import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import type { Subscription, SubscriptionStatus } from '@/lib/types';
import type { Database } from '@/lib/supabase';

const STATUSES: SubscriptionStatus[] = [
  'active', 'canceled', 'incomplete', 'incomplete_expired',
  'past_due', 'paused', 'trialing', 'unpaid',
];

function toStatus(s: string | null | undefined): SubscriptionStatus {
  return STATUSES.includes(s as SubscriptionStatus) ? (s as SubscriptionStatus) : 'active';
}

type Row = Database['public']['Tables']['subscriptions']['Row'];

export function mapRowToSubscription(row: Row): Subscription {
  return {
    id: row.id,
    userId: row.user_id,
    stripeSubscriptionId: row.stripe_subscription_id,
    stripePriceId: row.stripe_price_id,
    stripeCustomerId: row.stripe_customer_id,
    status: toStatus(row.status),
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Fetch the current user's active or trialing subscription (most recent by period end).
 */
export async function fetchSubscriptionByUserId(
  userId: string,
  client?: SupabaseClient<Database>
): Promise<Subscription | null> {
  const db = client ?? supabase;
  const { data, error } = await db
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .in('status', ['active', 'trialing', 'past_due'])
    .order('current_period_end', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('fetchSubscriptionByUserId error', { error: error.message });
    }
    return null;
  }
  return data ? mapRowToSubscription(data as Row) : null;
}

/**
 * Fetch any subscription for user (including canceled) for display.
 */
export async function fetchLatestSubscriptionByUserId(
  userId: string,
  client?: SupabaseClient<Database>
): Promise<Subscription | null> {
  const db = client ?? supabase;
  const { data, error } = await db
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('fetchLatestSubscriptionByUserId error', { error: error.message });
    }
    return null;
  }
  return data ? mapRowToSubscription(data as Row) : null;
}
