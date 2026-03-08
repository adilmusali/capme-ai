import { NextRequest, NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { getOrCreateStripeCustomer } from '@/lib/stripe-customer';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';

const AMOUNT_PRICE = 399; // $3.99 in cents
const AMOUNT_TAX = 32;    // $0.32 in cents
const TOTAL_CENTS = AMOUNT_PRICE + AMOUNT_TAX;

export async function POST(request: NextRequest) {
  try {
    const stripe = getStripe();
    const body = await request.json();
    const { eventId, eventName, matchCount, userEmail } = body as {
      eventId?: string;
      eventName?: string;
      matchCount?: number;
      userEmail?: string;
    };

    if (!eventId || !eventName || typeof matchCount !== 'number' || matchCount < 1) {
      return NextResponse.json(
        { error: 'Missing or invalid eventId, eventName, or matchCount' },
        { status: 400 }
      );
    }

    const email = typeof userEmail === 'string' && userEmail.trim() ? userEmail.trim() : undefined;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: 'Valid email is required' },
        { status: 400 }
      );
    }

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? request.nextUrl.origin;

    let customerId: string | undefined;
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.id) {
      try {
        customerId = await getOrCreateStripeCustomer(user.id, user.email ?? email, stripe);
      } catch {
        // Proceed with customer_email if customer creation fails
      }
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      ...(customerId
        ? { customer: customerId, customer_update: { address: 'auto' } }
        : { customer_email: email }
      ),
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: `Photo Collection - ${eventName}`,
              description: `${matchCount} photos and videos from your event`,
              images: [],
            },
            unit_amount: TOTAL_CENTS,
          },
          quantity: 1,
        },
      ],
      metadata: {
        eventId,
        eventName,
        matchCount: String(matchCount),
        userEmail: email,
      },
      success_url: `${baseUrl}/payment?success=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/payment?canceled=1`,
    });

    logger.info('Checkout session created', {
      eventId,
      matchCount,
      hasCustomer: !!customerId,
      sessionId: session.id,
    });
    return NextResponse.json({ url: session.url });
  } catch (err) {
    logger.error('Checkout creation error', {
      eventId: body.eventId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create checkout' },
      { status: 500 }
    );
  }
}
