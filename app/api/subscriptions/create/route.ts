import { NextRequest, NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { getOrCreateStripeCustomer } from '@/lib/stripe-customer';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

/**
 * Create a Stripe Checkout Session for subscription. Auth required.
 * Returns { url } to redirect to Stripe Checkout.
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const priceId = process.env.STRIPE_SUBSCRIPTION_PRICE_ID?.trim();
    if (!priceId) {
      return NextResponse.json(
        { error: 'Subscriptions not configured. Set STRIPE_SUBSCRIPTION_PRICE_ID.' },
        { status: 503 }
      );
    }

    const stripe = getStripe();
    const customerId = await getOrCreateStripeCustomer(user.id, user.email ?? null, stripe);
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? request.nextUrl.origin;

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      subscription_data: {
        metadata: { supabase_user_id: user.id },
      },
      success_url: `${baseUrl}/account/subscriptions?success=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/account/subscriptions?canceled=1`,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.error('POST /api/subscriptions/create error:', err);
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create checkout' },
      { status: 500 }
    );
  }
}
