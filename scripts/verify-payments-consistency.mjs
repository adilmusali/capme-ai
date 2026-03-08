/**
 * Optional script to verify payment data consistency between Stripe and Supabase.
 * Run from project root with env loaded (e.g. from .env.local).
 *
 * Usage:
 *   node --env-file=.env.local scripts/verify-payments-consistency.mjs
 *   Or on Node < 20: set env vars then node scripts/verify-payments-consistency.mjs
 *
 * Loads .env.local if --env-file is not used and NODE_ENV is not production.
 */
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

function loadEnvLocal() {
  const path = join(root, '.env.local');
  if (!existsSync(path)) return;
  const content = readFileSync(path, 'utf8');
  content.split('\n').forEach((line) => {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const i = trimmed.indexOf('=');
      if (i > 0) {
        const key = trimmed.slice(0, i).trim();
        let val = trimmed.slice(i + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
          val = val.slice(1, -1);
        process.env[key] = val;
      }
    }
  });
}

if (!process.env.STRIPE_SECRET_KEY) loadEnvLocal();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
if (!STRIPE_SECRET_KEY) {
  console.error('Missing STRIPE_SECRET_KEY');
  process.exit(1);
}

async function main() {
  const { createClient } = await import('@supabase/supabase-js');
  const Stripe = (await import('stripe')).default;

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const stripe = new Stripe(STRIPE_SECRET_KEY);

  const { data: rows, error } = await supabase
    .from('payments')
    .select('id, stripe_payment_intent_id, status, amount')
    .not('stripe_payment_intent_id', 'is', null);

  if (error) {
    console.error('Supabase error:', error.message);
    process.exit(1);
  }

  const byPiId = new Map();
  (rows || []).forEach((r) => {
    byPiId.set(r.stripe_payment_intent_id, { id: r.id, status: r.status, amount: r.amount });
  });

  let succeededStripe = 0;
  let refundedStripe = 0;
  const inStripeNotSupabase = [];
  const statusMismatch = [];

  for await (const pi of stripe.paymentIntents.list({ limit: 100 })) {
    if (pi.status === 'succeeded') succeededStripe++;
    const sup = byPiId.get(pi.id);
    if (!sup) {
      if (pi.status === 'succeeded') inStripeNotSupabase.push(pi.id);
      continue;
    }
    if (pi.status === 'succeeded' && sup.status !== 'succeeded' && sup.status !== 'refunded')
      statusMismatch.push({ piId: pi.id, supabaseStatus: sup.status });
    if (sup.status === 'refunded') refundedStripe++;
  }

  const succeededSupabase = (rows || []).filter((r) => r.status === 'succeeded').length;
  const refundedSupabase = (rows || []).filter((r) => r.status === 'refunded').length;

  console.log('--- Payments consistency report ---\n');
  console.log('Supabase payments (with stripe_payment_intent_id):', rows?.length ?? 0);
  console.log('  Succeeded:', succeededSupabase);
  console.log('  Refunded:', refundedSupabase);
  console.log('\nStripe PaymentIntents (sample up to 100):');
  console.log('  Succeeded:', succeededStripe);
  if (inStripeNotSupabase.length > 0)
    console.log('\nIn Stripe but not in Supabase (succeeded):', inStripeNotSupabase.slice(0, 10).join(', '), inStripeNotSupabase.length > 10 ? `... +${inStripeNotSupabase.length - 10} more` : '');
  if (statusMismatch.length > 0)
    console.log('\nStatus mismatch (Stripe succeeded, Supabase other):', statusMismatch.slice(0, 5));
  console.log('\nDone. Use Stripe Dashboard and Supabase SQL (see docs/payments-rollout.md) for full reconciliation.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
