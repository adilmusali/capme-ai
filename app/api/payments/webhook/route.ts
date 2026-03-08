import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { getStripeWebhookSecret } from '@/lib/stripe';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';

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
        const eventId = metadata.eventId ?? null;
        const eventName = metadata.eventName ?? '';
        const matchCount = parseInt(metadata.matchCount ?? '0', 10) || 0;
        const userEmail = metadata.userEmail ?? session.customer_email ?? session.customer_details?.email ?? null;
        const amount = session.amount_total ? session.amount_total / 100 : 4.31;

        if (!eventId) {
          console.warn('Webhook checkout.session.completed: missing eventId in metadata');
          break;
        }

        const paymentIntentId = typeof session.payment_intent === 'string'
          ? session.payment_intent
          : (session.payment_intent as Stripe.PaymentIntent)?.id ?? null;
        const customerId = typeof session.customer === 'string'
          ? session.customer
          : (session.customer as Stripe.Customer)?.id ?? null;

        const { error } = await supabase.from('payments').insert({
          claim_id: null,
          event_id: eventId,
          amount,
          stripe_id: session.id,
          stripe_payment_intent_id: paymentIntentId,
          stripe_customer_id: customerId,
          status: 'succeeded',
          payment_type: 'one_time',
          currency: 'usd',
          user_email: userEmail,
        });

        if (error) {
          logger.error('Webhook insert payment error', {
            eventId: metadata.eventId,
            sessionId: session.id,
            dbError: error.message,
          });
          return NextResponse.json({ error: 'Database error' }, { status: 500 });
        }
        logger.info('Payment recorded from checkout', {
          eventId: metadata.eventId,
          amount,
          sessionId: session.id,
        });
        break;
      }

      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge;
        const paymentIntentId = charge.payment_intent;
        if (!paymentIntentId || typeof paymentIntentId !== 'string') break;

        const { error } = await supabase
          .from('payments')
          .update({ status: 'refunded' })
          .eq('stripe_payment_intent_id', paymentIntentId);

        if (error) {
          logger.warn('Webhook update refund status error', {
            paymentIntentId,
            dbError: error.message,
          });
        } else {
          logger.info('Payment marked refunded', { paymentIntentId });
        }
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId = typeof subscription.customer === 'string'
          ? subscription.customer
          : (subscription.customer as Stripe.Customer)?.id;
        if (!customerId) break;

        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('stripe_customer_id', customerId)
          .single();

        const userId = (profile as { id?: string } | null)?.id;
        if (!userId) {
          if (process.env.NODE_ENV === 'development') {
            console.warn('Webhook subscription: no profile for customer', customerId);
          }
          break;
        }

        const priceId = subscription.items?.data?.[0]?.price?.id ?? null;
        const periodStart = subscription.current_period_start
          ? new Date(subscription.current_period_start * 1000).toISOString()
          : null;
        const periodEnd = subscription.current_period_end
          ? new Date(subscription.current_period_end * 1000).toISOString()
          : null;

        const { error } = await supabase
          .from('subscriptions')
          .upsert(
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
          logger.warn('Webhook subscription deleted update error', {
            subscriptionId: subscription.id,
            dbError: error.message,
          });
        } else {
          logger.info('Subscription marked canceled', { subscriptionId: subscription.id });
        }
        break;
      }

      default:
        // Unhandled event type - ignore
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
