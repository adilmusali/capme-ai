import { NextRequest, NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { getOrCreateStripeCustomer } from '@/lib/stripe-customer';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

/**
 * Create a Stripe Billing Portal session. Auth required.
 * Returns { url } to redirect to the portal (manage subscription, payment methods, invoices).
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const stripe = getStripe();
    const customerId = await getOrCreateStripeCustomer(user.id, user.email ?? null, stripe);
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? request.nextUrl.origin;

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${baseUrl}/account/subscriptions`,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.error('POST /api/subscriptions/portal error:', err);
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to open billing portal' },
      { status: 500 }
    );
  }
}
