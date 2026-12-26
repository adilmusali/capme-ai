import { NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { getOrCreateStripeCustomer } from '@/lib/stripe-customer';
import { requireActiveUser } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';

/**
 * Creates a Stripe SetupIntent so the logged-in active user can save a payment method.
 */
export async function POST() {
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
      logger.error('Setup intent creation failed', {
      route: 'POST /api/payments/setup-intent',
      error: err,
    });
    }
    return jsonError('Failed to create setup intent', 500);
  }
}
