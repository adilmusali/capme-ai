import { loadStripe, type Stripe } from '@stripe/stripe-js';

/**
 * Publishable key for client-side Stripe.js (Checkout redirects, Elements, etc.).
 * Safe to expose; must be NEXT_PUBLIC_ so it's available in the browser.
 */
export function getStripePublishableKey(): string | undefined {
  return process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? undefined;
}

let stripePromise: Promise<Stripe | null> | null = null;

/**
 * Load Stripe.js on the client. Call once before redirecting to Checkout or mounting Elements.
 * Returns null if NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is not set.
 */
export function getStripeClient(): Promise<Stripe | null> {
  const key = getStripePublishableKey();
  if (!key) {
    return Promise.resolve(null);
  }
  if (!stripePromise) {
    stripePromise = loadStripe(key);
  }
  return stripePromise;
}
