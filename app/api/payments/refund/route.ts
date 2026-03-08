import { NextRequest, NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { fetchPaymentById } from '@/lib/payments-api';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';

/**
 * Create a refund for a payment. Admin can refund any; organizer can refund only payments for their events.
 * Body: { paymentId: string, amount?: number } — amount in dollars for partial refund; omit for full refund.
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const { data: profile } = await (supabase as any)
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single();

    if (!profile || profile.status !== 'active') {
      return jsonError('Forbidden', 403);
    }

    const isAdmin = profile.role === 'admin';
    const isOrganizer = profile.role === 'organizer';
    if (!isAdmin && !isOrganizer) {
      return jsonError('Forbidden', 403);
    }

    const body = await request.json().catch(() => ({}));
    const paymentId = typeof body.paymentId === 'string' ? body.paymentId.trim() : null;
    if (!paymentId) {
      return NextResponse.json({ error: 'paymentId is required' }, { status: 400 });
    }

    const serviceSupabase = createServiceRoleClient();
    const payment = await fetchPaymentById(paymentId, serviceSupabase);
    if (!payment) {
      return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    }

    if (payment.status !== 'succeeded') {
      return NextResponse.json(
        { error: 'Only succeeded payments can be refunded' },
        { status: 400 }
      );
    }

    if (isOrganizer) {
      const { data: eventRows } = await (serviceSupabase as any)
        .from('events')
        .select('id')
        .eq('organizer_id', user.id);
      const organizerEventIds = (eventRows ?? []).map((r: { id: string }) => r.id);
      if (!payment.eventId || !organizerEventIds.includes(payment.eventId)) {
        return jsonError('Forbidden', 403);
      }
    }

    const stripe = getStripe();
    const paymentIntentId = payment.stripePaymentIntentId;
    if (!paymentIntentId) {
      return NextResponse.json(
        { error: 'Payment has no Stripe payment intent; cannot refund' },
        { status: 400 }
      );
    }

    let chargeId: string | null = payment.stripeChargeId ?? null;
    if (!chargeId) {
      const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
      chargeId = typeof pi.latest_charge === 'string'
        ? pi.latest_charge
        : (pi.latest_charge as { id: string })?.id ?? null;
    }
    if (!chargeId) {
      return NextResponse.json(
        { error: 'Could not resolve charge for refund' },
        { status: 400 }
      );
    }

    const amountCents = body.amount != null
      ? Math.round(Number(body.amount) * 100)
      : undefined;
    if (amountCents != null && (amountCents < 1 || amountCents > Math.round(payment.amount * 100))) {
      return NextResponse.json(
        { error: 'Invalid refund amount' },
        { status: 400 }
      );
    }

    await stripe.refunds.create({
      charge: chargeId,
      ...(amountCents != null && { amount: amountCents }),
    });

    logger.info('Refund created', {
      paymentId,
      chargeId,
      amountCents: amountCents ?? 'full',
      userId: user.id,
      role: profile.role,
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    logger.error('Refund failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    const message = err instanceof Error ? err.message : 'Refund failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
