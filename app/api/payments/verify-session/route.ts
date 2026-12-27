import { NextRequest, NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { enforceRateLimit } from '@/lib/rate-limit';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';

const STRIPE_CHECKOUT_SESSION_ID_REGEX = /^cs_(test|live)_[A-Za-z0-9]+$/;

/** Masks an email address (for example, "alex@example.com" -> "a***@example.com"). */
function maskEmail(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex === trimmed.length - 1) {
    return '';
  }
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  return `${local[0]}***@${domain}`;
}

/**
 * Verifies a Stripe Checkout session after redirect.
 * Rate-limited and masks customer email so unauthenticated requests cannot harvest full addresses.
 */
export async function GET(request: NextRequest) {
  const rateLimited = await enforceRateLimit(request, {
    bucket: 'payments-verify-session',
    limit: 20,
    windowMs: 60_000,
  });
  if (rateLimited) {
    return rateLimited;
  }

  const sessionId = request.nextUrl.searchParams.get('session_id')?.trim();
  if (!sessionId || !STRIPE_CHECKOUT_SESSION_ID_REGEX.test(sessionId)) {
    return jsonError('Invalid session_id', 400);
  }

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== 'paid') {
      return NextResponse.json({ verified: false, paid: false }, { status: 200 });
    }
    const metadata = session.metadata ?? {};
    const rawEmail =
      session.customer_email ?? session.customer_details?.email ?? metadata.userEmail ?? '';

    return NextResponse.json({
      verified: true,
      paid: true,
      claimId: metadata.claimId ?? null,
      eventName: metadata.eventName ?? '',
      matchCount: parseInt(metadata.matchCount ?? '0', 10) || 0,
      email: rawEmail ? maskEmail(rawEmail) : '',
    });
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Stripe session verification failed', {
      route: 'GET /api/payments/verify-session',
      error: err,
    });
    }
    return jsonError('Failed to verify session', 500);
  }
}
