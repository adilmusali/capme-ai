import { NextRequest, NextResponse } from 'next/server';
import { getAppBaseUrl, getStripe } from '@/lib/stripe';
import { getOrCreateStripeCustomer } from '@/lib/stripe-customer';
import { requireActiveUser } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';

/**
 * Creates a Stripe Billing Portal session for the logged-in active user.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireActiveUser();
    if ('response' in auth) {
      return auth.response;
    }

    const stripe = getStripe();
    const customerId = await getOrCreateStripeCustomer(
      auth.ctx.user.id,
      auth.ctx.user.email ?? null,
      stripe
    );
    const baseUrl = getAppBaseUrl(request);

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${baseUrl}/account/subscriptions`,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Billing portal creation failed', {
      route: 'POST /api/subscriptions/portal',
      error: err,
    });
    }
    return jsonError('Failed to open billing portal', 500);
  }
}
