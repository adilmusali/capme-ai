import Stripe from 'stripe';
import type { NextRequest } from 'next/server';

/** Pinned Stripe API version matching the installed stripe SDK. */
export const STRIPE_API_VERSION: Stripe.LatestApiVersion = '2026-02-25.clover';

function getStripeServer(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error(
      'STRIPE_SECRET_KEY is not set. Add it to .env.local (get keys from https://dashboard.stripe.com/apikeys).'
    );
  }
  return new Stripe(key, {
    apiVersion: STRIPE_API_VERSION,
    typescript: true,
  });
}

let stripeServer: Stripe | null = null;

/**
 * Returns the server-side Stripe client. Throws if STRIPE_SECRET_KEY is missing.
 */
export function getStripe(): Stripe {
  if (!stripeServer) {
    stripeServer = getStripeServer();
  }
  return stripeServer;
}

/**
 * Returns the webhook signing secret used to verify incoming Stripe webhook requests.
 */
export function getStripeWebhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error(
      'STRIPE_WEBHOOK_SECRET is not set. Get it from Stripe Dashboard -> Developers -> Webhooks, or use Stripe CLI for local testing.'
    );
  }
  return secret;
}

/**
 * Returns the trusted base URL for Stripe redirects (Checkout and Billing Portal).
 * In production, NEXT_PUBLIC_APP_URL is required so untrusted Host headers cannot spoof redirects.
 */
export function getAppBaseUrl(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    let parsed: URL;
    try {
      parsed = new URL(configured);
    } catch {
      throw new Error('NEXT_PUBLIC_APP_URL must be a valid http or https URL');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('NEXT_PUBLIC_APP_URL must use http or https');
    }
    return configured.replace(/\/+$/, '');
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('NEXT_PUBLIC_APP_URL must be configured in production');
  }

  return request.nextUrl.origin.replace(/\/+$/, '');
}
