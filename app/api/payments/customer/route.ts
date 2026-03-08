import { NextResponse } from 'next/server';
import { getOrCreateStripeCustomer } from '@/lib/stripe-customer';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

/**
 * Get or create Stripe Customer for the current user. Auth required.
 * Returns { stripeCustomerId }. Used before creating SetupIntent or when attaching payment methods.
 */
export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const stripeCustomerId = await getOrCreateStripeCustomer(
      user.id,
      user.email ?? null
    );
    return NextResponse.json({ stripeCustomerId });
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.error('GET /api/payments/customer error:', err);
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to get customer' },
      { status: 500 }
    );
  }
}
