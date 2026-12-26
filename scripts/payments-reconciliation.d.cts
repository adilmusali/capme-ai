export const STRIPE_API_VERSION: string;

export interface SupabasePaymentRow {
  id: string;
  stripe_payment_intent_id: string | null;
  status: string;
  amount: number;
}

export interface StripePaymentIntentLike {
  id: string;
  status: string;
}

export interface ReconciliationSummary {
  totalSupabase: number;
  succeededSupabase: number;
  refundedSupabase: number;
  succeededStripe: number;
  refundedStripe: number;
  inStripeNotSupabase: string[];
  statusMismatch: Array<{ piId: string; supabaseStatus: string }>;
}

export function reconcilePayments(
  supabaseRows: SupabasePaymentRow[],
  stripeIntents: StripePaymentIntentLike[]
): ReconciliationSummary;

export function formatReconciliationReport(summary: ReconciliationSummary): string;
