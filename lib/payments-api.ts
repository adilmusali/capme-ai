import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Payment, PaymentStatus, PaymentType } from '@/lib/types';
import type { Database } from '@/lib/supabase';

const PAYMENT_STATUSES = [
  'pending',
  'requires_payment_method',
  'processing',
  'succeeded',
  'canceled',
  'failed',
  'refunded',
] as const;

function toPaymentStatus(s: string | null | undefined): PaymentStatus {
  return PAYMENT_STATUSES.includes(s as any) ? (s as PaymentStatus) : 'pending';
}

const PAYMENT_TYPES = ['one_time', 'subscription'] as const;
function toPaymentType(s: string | null | undefined): PaymentType {
  return PAYMENT_TYPES.includes(s as any) ? (s as PaymentType) : 'one_time';
}

type PaymentRow = Database['public']['Tables']['payments']['Row'];
type PaymentRowWithEvent = PaymentRow & { events?: { name: string } | null };

export function mapRowToPayment(row: PaymentRowWithEvent, eventName?: string | null): Payment {
  return {
    id: row.id,
    claimId: row.claim_id,
    eventId: row.event_id,
    eventName: eventName ?? row.events?.name ?? undefined,
    userEmail: row.user_email,
    amount: Number(row.amount),
    currency: row.currency ?? 'usd',
    status: toPaymentStatus(row.status),
    paymentType: toPaymentType(row.payment_type),
    stripeId: row.stripe_id || undefined,
    stripePaymentIntentId: row.stripe_payment_intent_id ?? undefined,
    stripeChargeId: row.stripe_charge_id ?? undefined,
    stripeSubscriptionId: row.stripe_subscription_id ?? undefined,
    stripeCustomerId: row.stripe_customer_id ?? undefined,
    createdAt: row.created_at ?? '',
  };
}

export interface PaymentsFilters {
  eventId?: string | null;
  status?: string | null;
}

/**
 * Fetch payments for events owned by the given organizer.
 */
export async function fetchPaymentsForOrganizer(
  organizerId: string,
  filters: PaymentsFilters = {},
  client?: SupabaseClient<Database>
): Promise<Payment[]> {
  const db = client ?? supabase;

  const { data: eventRows, error: eventsError } = await (db as any)
    .from('events')
    .select('id')
    .eq('organizer_id', organizerId);

  if (eventsError || !eventRows?.length) {
    return [];
  }

  const eventIds = eventRows.map((r: { id: string }) => r.id);

  let query = (db as any)
    .from('payments')
    .select('id, claim_id, event_id, amount, stripe_id, stripe_payment_intent_id, stripe_charge_id, stripe_subscription_id, stripe_customer_id, status, payment_type, currency, user_email, created_at, events(name)')
    .in('event_id', eventIds)
    .order('created_at', { ascending: false });

  if (filters.eventId && eventIds.includes(filters.eventId)) {
    query = query.eq('event_id', filters.eventId);
  }
  if (filters.status) {
    query = query.eq('status', filters.status);
  }

  const { data, error } = await query;

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase fetchPaymentsForOrganizer error:', error.message);
    }
    return [];
  }

  return (data ?? []).map((row: PaymentRowWithEvent) => mapRowToPayment(row));
}

/**
 * Fetch a single payment by id (for refund validation). Returns null if not found.
 */
export async function fetchPaymentById(
  paymentId: string,
  client?: SupabaseClient<Database>
): Promise<Payment | null> {
  const db = client ?? supabase;
  const { data, error } = await (db as any)
    .from('payments')
    .select('id, claim_id, event_id, amount, stripe_id, stripe_payment_intent_id, stripe_charge_id, stripe_subscription_id, stripe_customer_id, status, payment_type, currency, user_email, created_at, events(name)')
    .eq('id', paymentId)
    .single();

  if (error || !data) return null;
  return mapRowToPayment(data as PaymentRowWithEvent);
}

/**
 * Fetch all payments (admin). Optional filters by eventId and status.
 */
export async function fetchPayments(
  filters: PaymentsFilters = {},
  client?: SupabaseClient<Database>
): Promise<Payment[]> {
  const db = client ?? supabase;

  let query = (db as any)
    .from('payments')
    .select('id, claim_id, event_id, amount, stripe_id, stripe_payment_intent_id, stripe_charge_id, stripe_subscription_id, stripe_customer_id, status, payment_type, currency, user_email, created_at, events(name)')
    .order('created_at', { ascending: false });

  if (filters.eventId) {
    query = query.eq('event_id', filters.eventId);
  }
  if (filters.status) {
    query = query.eq('status', filters.status);
  }

  const { data, error } = await query;

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase fetchPayments error:', error.message);
    }
    return [];
  }

  return (data ?? []).map((row: PaymentRowWithEvent) => mapRowToPayment(row));
}
