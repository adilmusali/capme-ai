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
import reconciliation from './payments-reconciliation.cjs';

const { STRIPE_API_VERSION, reconcilePayments, formatReconciliationReport } = reconciliation;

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
  const stripe = new Stripe(STRIPE_SECRET_KEY, { apiVersion: STRIPE_API_VERSION });

  const { data: rows, error } = await supabase
    .from('payments')
    .select('id, stripe_payment_intent_id, status, amount')
    .not('stripe_payment_intent_id', 'is', null);

  if (error) {
    console.error('Supabase error:', error.message);
    process.exit(1);
  }

  const intents = [];
  for await (const pi of stripe.paymentIntents.list({ limit: 100 })) {
    intents.push({ id: pi.id, status: pi.status });
  }

  const summary = reconcilePayments(rows || [], intents);
  console.log(formatReconciliationReport(summary));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
