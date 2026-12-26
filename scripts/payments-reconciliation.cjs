/** Pinned Stripe API version matching lib/stripe.ts. */
const STRIPE_API_VERSION = '2026-02-25.clover';

/**
 * Compares Supabase payment rows against Stripe PaymentIntents to detect missing
 * records or mismatched statuses.
 */
function reconcilePayments(supabaseRows, stripeIntents) {
  const rows = Array.isArray(supabaseRows) ? supabaseRows : [];
  const intents = Array.isArray(stripeIntents) ? stripeIntents : [];

  const byPiId = new Map();
  for (const row of rows) {
    if (row && row.stripe_payment_intent_id) {
      byPiId.set(row.stripe_payment_intent_id, {
        id: row.id,
        status: row.status,
        amount: row.amount,
      });
    }
  }

  let succeededStripe = 0;
  let refundedStripe = 0;
  const inStripeNotSupabase = [];
  const statusMismatch = [];

  for (const pi of intents) {
    if (pi.status === 'succeeded') {
      succeededStripe++;
    }
    const sup = byPiId.get(pi.id);
    if (!sup) {
      if (pi.status === 'succeeded') {
        inStripeNotSupabase.push(pi.id);
      }
      continue;
    }
    if (pi.status === 'succeeded' && sup.status !== 'succeeded' && sup.status !== 'refunded') {
      statusMismatch.push({ piId: pi.id, supabaseStatus: sup.status });
    }
    if (sup.status === 'refunded') {
      refundedStripe++;
    }
  }

  const succeededSupabase = rows.filter((r) => r.status === 'succeeded').length;
  const refundedSupabase = rows.filter((r) => r.status === 'refunded').length;

  return {
    totalSupabase: rows.length,
    succeededSupabase,
    refundedSupabase,
    succeededStripe,
    refundedStripe,
    inStripeNotSupabase,
    statusMismatch,
  };
}

/**
 * Formats a human-readable summary report from a reconciliation result.
 */
function formatReconciliationReport(summary) {
  const lines = [
    '--- Payments consistency report ---',
    '',
    `Supabase payments (with stripe_payment_intent_id): ${summary.totalSupabase}`,
    `  Succeeded: ${summary.succeededSupabase}`,
    `  Refunded: ${summary.refundedSupabase}`,
    '',
    'Stripe PaymentIntents (sample up to 100):',
    `  Succeeded: ${summary.succeededStripe}`,
  ];

  if (summary.inStripeNotSupabase.length > 0) {
    const preview = summary.inStripeNotSupabase.slice(0, 10).join(', ');
    const extra =
      summary.inStripeNotSupabase.length > 10
        ? ` ... +${summary.inStripeNotSupabase.length - 10} more`
        : '';
    lines.push('', `In Stripe but not in Supabase (succeeded): ${preview}${extra}`);
  }

  if (summary.statusMismatch.length > 0) {
    lines.push(
      '',
      `Status mismatch (Stripe succeeded, Supabase other): ${JSON.stringify(
        summary.statusMismatch.slice(0, 5)
      )}`
    );
  }

  lines.push(
    '',
    'Done. Use Stripe Dashboard and Supabase SQL (see docs/payments-rollout.md) for full reconciliation.'
  );

  return lines.join('\n');
}

module.exports = {
  STRIPE_API_VERSION,
  reconcilePayments,
  formatReconciliationReport,
};
