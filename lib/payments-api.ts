import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase, type Database } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import type { Payment, PaymentStatus, PaymentType } from '@/lib/types';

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
  return PAYMENT_STATUSES.includes(s as PaymentStatus) ? (s as PaymentStatus) : 'pending';
}

const PAYMENT_TYPES = ['one_time', 'subscription'] as const;
function toPaymentType(s: string | null | undefined): PaymentType {
  return PAYMENT_TYPES.includes(s as PaymentType) ? (s as PaymentType) : 'one_time';
}

type PaymentRow = Database['public']['Tables']['payments']['Row'];
type PaymentRowWithEvent = PaymentRow & { events?: { name: string } | null };

const PAYMENT_SELECT =
  'id, claim_id, event_id, amount, stripe_id, stripe_payment_intent_id, stripe_charge_id, stripe_subscription_id, stripe_customer_id, status, payment_type, currency, user_email, created_at, events(name)' as const;

function clampPaymentsLimit(limit?: number): number {
  if (typeof limit === 'number' && Number.isFinite(limit)) {
    return Math.min(Math.max(Math.floor(limit), 1), 500);
  }
  return 200;
}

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
  limit?: number;
}

/**
 * Fetches payments for events owned by the given organizer.
 * Returns an empty list if the requested eventId is not owned by this organizer.
 */
export async function fetchPaymentsForOrganizer(
  organizerId: string,
  filters: PaymentsFilters = {},
  client?: SupabaseClient<Database>
): Promise<Payment[]> {
  const db = client ?? supabase;

  const { data: eventRows, error: eventsError } = await db
    .from('events')
    .select('id')
    .eq('organizer_id', organizerId);

  if (eventsError || !eventRows?.length) {
    return [];
  }

  const eventIds = eventRows.map((r) => r.id);

  if (filters.eventId && !eventIds.includes(filters.eventId)) {
    return [];
  }

  let query = db
    .from('payments')
    .select(PAYMENT_SELECT)
    .in('event_id', eventIds)
    .order('created_at', { ascending: false })
    .limit(clampPaymentsLimit(filters.limit));

  if (filters.eventId) {
    query = query.eq('event_id', filters.eventId);
  }
  if (filters.status) {
    query = query.eq('status', filters.status);
  }

  const { data, error } = await query;

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase fetchPaymentsForOrganizer error', { error: error.message });
    }
    return [];
  }

  return ((data ?? []) as unknown as PaymentRowWithEvent[]).map((row) => mapRowToPayment(row));
}

/**
 * Fetches a single payment by ID (used when validating refunds).
 */
export async function fetchPaymentById(
  paymentId: string,
  client?: SupabaseClient<Database>
): Promise<Payment | null> {
  const db = client ?? supabase;
  const { data, error } = await db
    .from('payments')
    .select(PAYMENT_SELECT)
    .eq('id', paymentId)
    .single();

  if (error || !data) return null;
  return mapRowToPayment(data as unknown as PaymentRowWithEvent);
}

/**
 * Fetches payments for admins with optional event/status filters and a bounded row limit.
 */
export async function fetchPayments(
  filters: PaymentsFilters = {},
  client?: SupabaseClient<Database>
): Promise<Payment[]> {
  const db = client ?? supabase;

  let query = db
    .from('payments')
    .select(PAYMENT_SELECT)
    .order('created_at', { ascending: false })
    .limit(clampPaymentsLimit(filters.limit));

  if (filters.eventId) {
    query = query.eq('event_id', filters.eventId);
  }
  if (filters.status) {
    query = query.eq('status', filters.status);
  }

  const { data, error } = await query;

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase fetchPayments error', { error: error.message });
    }
    return [];
  }

  return ((data ?? []) as unknown as PaymentRowWithEvent[]).map((row) => mapRowToPayment(row));
}
