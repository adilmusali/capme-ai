import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAppBaseUrl, getStripe } from '@/lib/stripe';
import { getOrCreateStripeCustomer } from '@/lib/stripe-customer';
import { fetchPublicEventById } from '@/lib/events-api';
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server';
import { enforceRateLimit } from '@/lib/rate-limit';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';
import { TOTAL_CHECKOUT_CENTS } from '@/lib/pricing';

const checkoutBodySchema = z.object({
  eventId: z.string().uuid('Invalid eventId'),
  claimId: z.string().uuid('Invalid claimId').optional(),
  matchCount: z.number().int().min(1).max(5000).optional(),
  userEmail: z.string().trim().email('Valid email is required').max(254),
});

/**
 * Creates a Stripe Checkout Session for a photo collection purchase.
 * Looks up the event (and optional claim) on the server so clients cannot spoof names or pricing.
 */
export async function POST(request: NextRequest) {
  const rateLimited = await enforceRateLimit(request, {
    bucket: 'payments-checkout',
    limit: 10,
    windowMs: 60_000,
  });
  if (rateLimited) {
    return rateLimited;
  }

  let eventIdForLog: string | undefined;

  try {
    const raw = await request.json().catch(() => ({}));
    const parsed = checkoutBodySchema.safeParse(raw);
    if (!parsed.success) {
      const msg = parsed.error.flatten().formErrors[0] ?? 'Invalid checkout request';
      return jsonError(msg, 400);
    }

    const { eventId, claimId, matchCount, userEmail } = parsed.data;
    eventIdForLog = eventId;

    const event = await fetchPublicEventById(eventId);
    if (!event) {
      return jsonError('Event not found', 404);
    }

    let resolvedMatchCount = matchCount ?? 0;

    if (claimId) {
      const serviceClient = createServiceRoleClient();
      const { data: claim, error: claimError } = await serviceClient
        .from('claims')
        .select('id, event_id, matched_media_ids, payment_status, user_email')
        .eq('id', claimId)
        .maybeSingle();

      if (claimError || !claim || claim.event_id !== eventId) {
        return jsonError('Claim not found for this event', 404);
      }
      if (claim.payment_status === 'paid') {
        return jsonError('This claim has already been paid', 409);
      }
      if (claim.payment_status === 'refunded' || claim.payment_status === 'rejected') {
        return jsonError('This claim is no longer eligible for purchase', 400);
      }

      if (!claim.user_email) {
        await serviceClient
          .from('claims')
          .update({ user_email: userEmail })
          .eq('id', claim.id);
      }

      const dbMatchCount = Array.isArray(claim.matched_media_ids)
        ? claim.matched_media_ids.length
        : 0;
      resolvedMatchCount = Math.max(1, dbMatchCount);
    } else if (resolvedMatchCount < 1) {
      return jsonError('Missing or invalid matchCount', 400);
    }

    const stripe = getStripe();
    const baseUrl = getAppBaseUrl(request);

    let customerId: string | undefined;
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user?.id) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('status')
        .eq('id', user.id)
        .single();

      if (profile && profile.status !== 'active') {
        return jsonError('Account is not active', 403);
      }

      try {
        customerId = await getOrCreateStripeCustomer(user.id, user.email ?? userEmail, stripe);
      } catch {
        // Fall back to customer_email if customer lookup fails
      }
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      ...(customerId
        ? { customer: customerId, customer_update: { address: 'auto' } }
        : { customer_email: userEmail }),
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: `Photo Collection - ${event.name}`,
              description: `${resolvedMatchCount} photos and videos from your event`,
              images: [],
            },
            unit_amount: TOTAL_CHECKOUT_CENTS,
          },
          quantity: 1,
        },
      ],
      metadata: {
        eventId: event.id,
        eventName: event.name,
        matchCount: String(resolvedMatchCount),
        userEmail,
        ...(claimId ? { claimId } : {}),
      },
      success_url: `${baseUrl}/payment?success=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/payment?canceled=1`,
    });

    logger.info('Checkout session created', {
      eventId: event.id,
      claimId: claimId ?? null,
      matchCount: resolvedMatchCount,
      hasCustomer: !!customerId,
      sessionId: session.id,
    });
    return NextResponse.json({ url: session.url });
  } catch (err) {
    logger.error('Checkout creation error', {
      eventId: eventIdForLog ?? null,
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonError('Failed to create checkout', 500);
  }
}
