import Stripe from 'stripe';

/**
 * Server-side Stripe client. Use only in API routes, Server Actions, or server components.
 * Requires STRIPE_SECRET_KEY in env (use test keys in development).
 */
function getStripeServer(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error(
      'STRIPE_SECRET_KEY is not set. Add it to .env.local (get keys from https://dashboard.stripe.com/apikeys).'
    );
  }
  return new Stripe(key, {
    typescript: true,
  });
}

/** Lazy singleton for the server Stripe instance. */
let stripeServer: Stripe | null = null;

/**
 * Returns the server Stripe instance. Throws if STRIPE_SECRET_KEY is missing.
 * Use in API routes and server-only code.
 */
export function getStripe(): Stripe {
  if (!stripeServer) {
    stripeServer = getStripeServer();
  }
  return stripeServer;
}

/**
 * Returns the webhook signing secret. Required for verifying Stripe webhook events.
 * Use in POST /api/payments/webhook (or similar).
 */
export function getStripeWebhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error(
      'STRIPE_WEBHOOK_SECRET is not set. Get it from Stripe Dashboard → Developers → Webhooks, or use Stripe CLI for local testing.'
    );
  }
  return secret;
}
