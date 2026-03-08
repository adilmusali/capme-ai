import { NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { getOrCreateStripeCustomer } from '@/lib/stripe-customer';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

/**
 * Create a SetupIntent for the current user's Stripe Customer. Auth required.
 * Returns { clientSecret } for use with Stripe Elements to save a payment method.
 */
export async function POST() {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const stripe = getStripe();
    const customerId = await getOrCreateStripeCustomer(
      user.id,
      user.email ?? null,
      stripe
    );

    const setupIntent = await stripe.setupIntents.create({
      customer: customerId,
      payment_method_types: ['card'],
      usage: 'off_session',
    });

    return NextResponse.json({
      clientSecret: setupIntent.client_secret,
    });
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.error('POST /api/payments/setup-intent error:', err);
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create setup intent' },
      { status: 500 }
    );
  }
}
