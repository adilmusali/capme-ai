import {
  STRIPE_API_VERSION,
  formatReconciliationReport,
  reconcilePayments,
} from '@/scripts/payments-reconciliation.cjs';
import { STRIPE_API_VERSION as APP_STRIPE_API_VERSION } from '@/lib/stripe';

describe('payments consistency reconciliation', () => {
  it('pins the same Stripe API version as lib/stripe.ts', () => {
    expect(STRIPE_API_VERSION).toBe(APP_STRIPE_API_VERSION);
  });

  it('detects matched, refunded, missing-in-Supabase, and status-mismatched intents', () => {
    const supabaseRows = [
      { id: 'p1', stripe_payment_intent_id: 'pi_ok', status: 'succeeded', amount: 4.31 },
      { id: 'p2', stripe_payment_intent_id: 'pi_ref', status: 'refunded', amount: 4.31 },
      { id: 'p3', stripe_payment_intent_id: 'pi_mismatch', status: 'pending', amount: 4.31 },
    ];

    const stripeIntents = [
      { id: 'pi_ok', status: 'succeeded' },
      { id: 'pi_ref', status: 'succeeded' },
      { id: 'pi_mismatch', status: 'succeeded' },
      { id: 'pi_missing', status: 'succeeded' },
      { id: 'pi_canceled', status: 'canceled' },
    ];

    const summary = reconcilePayments(supabaseRows, stripeIntents);

    expect(summary).toEqual({
      totalSupabase: 3,
      succeededSupabase: 1,
      refundedSupabase: 1,
      succeededStripe: 4,
      refundedStripe: 1,
      inStripeNotSupabase: ['pi_missing'],
      statusMismatch: [{ piId: 'pi_mismatch', supabaseStatus: 'pending' }],
    });

    const report = formatReconciliationReport(summary);
    expect(report).toContain('pi_missing');
    expect(report).toContain('pi_mismatch');
    expect(report).toContain('Succeeded: 4');
  });
});
