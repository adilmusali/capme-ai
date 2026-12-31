import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { computeDownloadExpiryIso, invalidateClaimArchive } from '@/lib/claim-fulfillment';
import { claimPaidEvent, inngest } from '@/lib/inngest/client';
import { getStripeWebhookSecret } from '@/lib/stripe';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { isValidUuid } from '@/lib/upload-validation';
import { logger } from '@/lib/logger';

function unixToIso(seconds: number | null | undefined): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
  return new Date(seconds * 1000).toISOString();
}

export async function POST(request: NextRequest) {
  const body = await request.text();
  const signature = request.headers.get('stripe-signature');

  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature header' }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = Stripe.webhooks.constructEvent(body, signature, getStripeWebhookSecret());
  } catch (err) {
    logger.error('Webhook signature verification failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  logger.info('Stripe webhook received', { type: event.type, id: event.id });

  const supabase = createServiceRoleClient();

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode !== 'payment') break;

        const metadata = session.metadata ?? {};
        const eventId = isValidUuid(metadata.eventId) ? metadata.eventId : null;
        const rawClaimId = isValidUuid(metadata.claimId) ? metadata.claimId : null;
        const userEmail =
          metadata.userEmail ??
          session.customer_email ??
          session.customer_details?.email ??
          null;
        const amount = session.amount_total ? session.amount_total / 100 : 4.31;
        const currency = (session.currency ?? 'usd').toLowerCase();

        if (!eventId) {
          logger.warn('Webhook checkout.session.completed missing valid eventId', {
            sessionId: session.id,
          });
          break;
        }

        // Verify optional claimId belongs to this event before linking it
        let verifiedClaimId: string | null = null;
        let existingClaimRow: {
          id: string;
          event_id: string;
          payment_status?: string;
          download_token_nonce?: string | null;
          download_expires_at?: string | null;
          user_email?: string | null;
        } | null = null;
        if (rawClaimId) {
          const { data: claimRow } = await supabase
            .from('claims')
            .select(
              'id, event_id, payment_status, download_token_nonce, download_expires_at, user_email'
            )
            .eq('id', rawClaimId)
            .maybeSingle();

          if (claimRow && claimRow.event_id === eventId) {
            verifiedClaimId = claimRow.id;
            existingClaimRow = claimRow;
          }
        }

        const paymentIntentId =
          typeof session.payment_intent === 'string'
            ? session.payment_intent
            : (session.payment_intent as Stripe.PaymentIntent | null)?.id ?? null;
        const customerId =
          typeof session.customer === 'string'
            ? session.customer
            : (session.customer as Stripe.Customer | null)?.id ?? null;

        // Upsert by stripe_id so replayed webhooks never create duplicate payment rows
        const { error: paymentError } = await supabase.from('payments').upsert(
          {
            claim_id: verifiedClaimId,
            event_id: eventId,
            amount,
            stripe_id: session.id,
            stripe_payment_intent_id: paymentIntentId,
            stripe_customer_id: customerId,
            status: 'succeeded',
            payment_type: 'one_time',
            currency,
            user_email: userEmail,
          },
          { onConflict: 'stripe_id' }
        );

        if (paymentError) {
          logger.error('Webhook upsert payment error', {
            eventId,
            sessionId: session.id,
            dbError: paymentError.message,
          });
          return NextResponse.json({ error: 'Database error' }, { status: 500 });
        }

        // Mark linked claim as paid once the payment row is persisted (never overwriting refunded/rejected)
        if (
          verifiedClaimId &&
          existingClaimRow?.payment_status !== 'refunded' &&
          existingClaimRow?.payment_status !== 'rejected'
        ) {
          const nonce = existingClaimRow?.download_token_nonce ?? crypto.randomUUID();
          const expiresAt = existingClaimRow?.download_expires_at ?? computeDownloadExpiryIso();
          const resolvedEmail = userEmail ?? existingClaimRow?.user_email ?? null;

          const { error: claimUpdateError } = await supabase
            .from('claims')
            .update({
              payment_status: 'paid',
              stripe_checkout_session_id: session.id,
              download_token_nonce: nonce,
              download_expires_at: expiresAt,
              download_url: `/download/${verifiedClaimId}`,
              ...(resolvedEmail ? { user_email: resolvedEmail } : {}),
            })
            .eq('id', verifiedClaimId)
            .eq('event_id', eventId);

          if (claimUpdateError) {
            logger.error('Webhook update claim paid status error', {
              claimId: verifiedClaimId,
              sessionId: session.id,
              dbError: claimUpdateError.message,
            });
            return NextResponse.json({ error: 'Database error' }, { status: 500 });
          }

          try {
            await inngest.send(
              claimPaidEvent.create({
                claimId: verifiedClaimId,
                eventId,
              })
            );
          } catch (inngestErr) {
            logger.warn('Failed to enqueue paid claim fulfillment job', {
              claimId: verifiedClaimId,
              eventId,
              error: inngestErr instanceof Error ? inngestErr.message : String(inngestErr),
            });
          }
        }

        logger.info('Payment recorded from checkout', {
          eventId,
          claimId: verifiedClaimId,
          amount,
          sessionId: session.id,
        });
        break;
      }

      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge;
        const paymentIntentId =
          typeof charge.payment_intent === 'string'
            ? charge.payment_intent
            : (charge.payment_intent as Stripe.PaymentIntent | null)?.id ?? null;
        if (!paymentIntentId) break;

        const isFullRefund = charge.amount > 0 && charge.amount_refunded >= charge.amount;

        if (!isFullRefund) {
          const { error: partialError } = await supabase
            .from('payments')
            .update({ stripe_charge_id: charge.id })
            .eq('stripe_payment_intent_id', paymentIntentId);

          if (partialError) {
            logger.error('Webhook partial refund update error', {
              paymentIntentId,
              dbError: partialError.message,
            });
            return NextResponse.json({ error: 'Database error' }, { status: 500 });
          }
          logger.info('Partial refund recorded on charge', {
            paymentIntentId,
            amountRefunded: charge.amount_refunded,
            amountTotal: charge.amount,
          });
          break;
        }

        const { data: updatedPayments, error: refundError } = await supabase
          .from('payments')
          .update({ status: 'refunded', stripe_charge_id: charge.id })
          .eq('stripe_payment_intent_id', paymentIntentId)
          .select('claim_id');

        if (refundError) {
          logger.error('Webhook update refund status error', {
            paymentIntentId,
            dbError: refundError.message,
          });
          return NextResponse.json({ error: 'Database error' }, { status: 500 });
        }

        const claimIds = (updatedPayments ?? [])
          .map((row) => row.claim_id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0);

        if (claimIds.length > 0) {
          const { data: refundedClaims, error: claimRefundError } = await supabase
            .from('claims')
            .update({
              payment_status: 'refunded',
              download_token_nonce: null,
              download_expires_at: null,
            })
            .in('id', claimIds)
            .select('id, archive_path');

          if (claimRefundError) {
            logger.error('Webhook update claim refunded status error', {
              paymentIntentId,
              dbError: claimRefundError.message,
            });
            return NextResponse.json({ error: 'Database error' }, { status: 500 });
          }

          for (const refundedClaim of refundedClaims ?? []) {
            await invalidateClaimArchive(refundedClaim.id, refundedClaim.archive_path, supabase);
          }
        }

        logger.info('Payment marked refunded', { paymentIntentId });
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId =
          typeof subscription.customer === 'string'
            ? subscription.customer
            : (subscription.customer as Stripe.Customer | null)?.id;
        if (!customerId) break;

        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('stripe_customer_id', customerId)
          .single();

        const userId = profile?.id;
        if (!userId) {
          logger.warn('Webhook subscription has no matching profile', {
            subscriptionId: subscription.id,
          });
          break;
        }

        // In Stripe API v20+, billing period dates live on each subscription item
        const firstItem = subscription.items?.data?.[0];
        const priceId = firstItem?.price?.id ?? null;
        const periodStart = unixToIso(firstItem?.current_period_start);
        const periodEnd = unixToIso(firstItem?.current_period_end);

        const { error } = await supabase.from('subscriptions').upsert(
          {
            user_id: userId,
            stripe_subscription_id: subscription.id,
            stripe_price_id: priceId,
            stripe_customer_id: customerId,
            status: subscription.status,
            current_period_start: periodStart,
            current_period_end: periodEnd,
            cancel_at_period_end: subscription.cancel_at_period_end ?? false,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'stripe_subscription_id' }
        );

        if (error) {
          logger.error('Webhook subscription upsert error', {
            subscriptionId: subscription.id,
            dbError: error.message,
          });
          return NextResponse.json({ error: 'Database error' }, { status: 500 });
        }
        logger.info('Subscription synced', {
          subscriptionId: subscription.id,
          status: subscription.status,
          userId,
        });
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        const { error } = await supabase
          .from('subscriptions')
          .update({ status: 'canceled', updated_at: new Date().toISOString() })
          .eq('stripe_subscription_id', subscription.id);

        if (error) {
          logger.error('Webhook subscription deleted update error', {
            subscriptionId: subscription.id,
            dbError: error.message,
          });
          return NextResponse.json({ error: 'Database error' }, { status: 500 });
        }
        logger.info('Subscription marked canceled', { subscriptionId: subscription.id });
        break;
      }

      default:
        break;
    }
  } catch (err) {
    logger.error('Webhook processing error', {
      eventType: event.type,
      eventId: event.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ error: 'Processing failed' }, { status: 500 });
  }

  return NextResponse.json({ received: true }, { status: 200 });
}
