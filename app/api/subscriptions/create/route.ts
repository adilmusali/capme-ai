import { NextRequest, NextResponse } from 'next/server';
import { getAppBaseUrl, getStripe } from '@/lib/stripe';
import { getOrCreateStripeCustomer } from '@/lib/stripe-customer';
import { fetchSubscriptionByUserId } from '@/lib/subscriptions-api';
import { requireActiveUser } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';

/**
 * Creates a Stripe Checkout Session for a new subscription.
 * Blocks duplicate subscriptions if the user already has an active, trialing, or past_due plan.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireActiveUser();
    if ('response' in auth) {
      return auth.response;
    }

    const existing = await fetchSubscriptionByUserId(auth.ctx.user.id, auth.ctx.supabase);
    if (existing) {
      return jsonError(
        'An active subscription already exists. Manage it in the billing portal.',
        409
      );
    }

    const priceId = process.env.STRIPE_SUBSCRIPTION_PRICE_ID?.trim();
    if (!priceId) {
      return jsonError('Subscriptions are not configured', 503);
    }

    const stripe = getStripe();
    const customerId = await getOrCreateStripeCustomer(
      auth.ctx.user.id,
      auth.ctx.user.email ?? null,
      stripe
    );
    const baseUrl = getAppBaseUrl(request);

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      subscription_data: {
        metadata: { supabase_user_id: auth.ctx.user.id },
      },
      success_url: `${baseUrl}/account/subscriptions?success=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/account/subscriptions?canceled=1`,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Subscription checkout creation failed', {
      route: 'POST /api/subscriptions/create',
      error: err,
    });
    }
    return jsonError('Failed to create checkout', 500);
  }
}
