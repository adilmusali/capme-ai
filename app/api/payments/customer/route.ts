import { NextResponse } from 'next/server';
import { getOrCreateStripeCustomer } from '@/lib/stripe-customer';
import { requireActiveUser } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';

/**
 * Returns or creates the Stripe Customer ID for the logged-in active user.
 */
export async function GET() {
  try {
    const auth = await requireActiveUser();
    if ('response' in auth) {
      return auth.response;
    }

    const stripeCustomerId = await getOrCreateStripeCustomer(
      auth.ctx.user.id,
      auth.ctx.user.email ?? null
    );
    return NextResponse.json({ stripeCustomerId });
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.error('GET /api/payments/customer error:', err);
    }
    return jsonError('Failed to get customer', 500);
  }
}
