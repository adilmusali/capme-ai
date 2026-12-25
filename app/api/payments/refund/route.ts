import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getStripe } from '@/lib/stripe';
import { fetchPaymentById } from '@/lib/payments-api';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';

const refundBodySchema = z.object({
  paymentId: z.string().uuid('Invalid paymentId'),
  amount: z.number().finite().positive().optional(),
});

/**
 * Issues a full or partial Stripe refund for a succeeded payment.
 * Active admins can refund any payment; active organizers can refund only their own events.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireRole(['organizer', 'admin']);
    if ('response' in auth) {
      return auth.response;
    }

    const raw = await request.json().catch(() => ({}));
    const parsed = refundBodySchema.safeParse(raw);
    if (!parsed.success) {
      const msg = parsed.error.flatten().formErrors[0] ?? 'Invalid refund request';
      return jsonError(msg, 400);
    }

    const { paymentId, amount } = parsed.data;
    const isOrganizer = auth.ctx.profile.role === 'organizer';

    const serviceSupabase = createServiceRoleClient();
    const payment = await fetchPaymentById(paymentId, serviceSupabase);
    if (!payment) {
      return jsonError('Payment not found', 404);
    }

    if (payment.status !== 'succeeded') {
      return jsonError('Only succeeded payments can be refunded', 400);
    }

    if (isOrganizer) {
      const { data: eventRows } = await auth.ctx.supabase
        .from('events')
        .select('id')
        .eq('organizer_id', auth.ctx.user.id);
      const organizerEventIds = (eventRows ?? []).map((r) => r.id);
      if (!payment.eventId || !organizerEventIds.includes(payment.eventId)) {
        return jsonError('Forbidden', 403);
      }
    }

    const stripe = getStripe();
    const paymentIntentId = payment.stripePaymentIntentId;
    if (!paymentIntentId) {
      return jsonError('Payment has no Stripe payment intent; cannot refund', 400);
    }

    let chargeId: string | null = payment.stripeChargeId ?? null;
    if (!chargeId) {
      const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
      chargeId =
        typeof pi.latest_charge === 'string'
          ? pi.latest_charge
          : (pi.latest_charge as { id: string } | null)?.id ?? null;
    }
    if (!chargeId) {
      return jsonError('Could not resolve charge for refund', 400);
    }

    const maxRefundCents = Math.round(payment.amount * 100);
    const amountCents = amount !== undefined ? Math.round(amount * 100) : undefined;
    if (
      amountCents !== undefined &&
      (!Number.isFinite(amountCents) || amountCents < 1 || amountCents > maxRefundCents)
    ) {
      return jsonError('Invalid refund amount', 400);
    }

    const idempotencyKey = `refund:${payment.id}:${chargeId}:${amountCents ?? 'full'}`;

    await stripe.refunds.create(
      {
        charge: chargeId,
        ...(amountCents !== undefined && { amount: amountCents }),
      },
      { idempotencyKey }
    );

    logger.info('Refund created', {
      paymentId,
      chargeId,
      amountCents: amountCents ?? 'full',
      userId: auth.ctx.user.id,
      role: auth.ctx.profile.role,
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    logger.error('Refund failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonError('Refund failed', 500);
  }
}
