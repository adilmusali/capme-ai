import { NextRequest } from 'next/server';
import Stripe from 'stripe';
import { POST as checkoutPost } from '@/app/api/payments/checkout/route';
import { POST as webhookPost } from '@/app/api/payments/webhook/route';
import { POST as refundPost } from '@/app/api/payments/refund/route';
import { GET as verifySessionGet } from '@/app/api/payments/verify-session/route';
import { resetRateLimitStore } from '@/lib/rate-limit';
import { getStripe, getStripeWebhookSecret } from '@/lib/stripe';
import { fetchPublicEventById } from '@/lib/events-api';
import { fetchPaymentById } from '@/lib/payments-api';
import { requireRole } from '@/lib/api-auth';
import { inngest } from '@/lib/inngest/client';
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server';

jest.mock('@/lib/inngest/client', () => ({
  inngest: { send: jest.fn().mockResolvedValue(undefined) },
  claimPaidEvent: {
    create: jest.fn((data: unknown) => ({ name: 'capme/claim.paid', data })),
  },
}));

jest.mock('@/lib/stripe', () => ({
  getStripe: jest.fn(),
  getStripeWebhookSecret: jest.fn().mockReturnValue('whsec_test'),
  getAppBaseUrl: jest.fn().mockReturnValue('https://capme.test'),
}));

jest.mock('@/lib/events-api', () => ({
  fetchPublicEventById: jest.fn(),
}));

jest.mock('@/lib/payments-api', () => ({
  fetchPaymentById: jest.fn(),
}));

jest.mock('@/lib/api-auth', () => ({
  requireRole: jest.fn(),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
  createServiceRoleClient: jest.fn(),
}));

const VALID_EVENT_ID = '550e8400-e29b-41d4-a716-446655440000';
const VALID_CLAIM_ID = '660e8400-e29b-41d4-a716-446655440001';
const VALID_PAYMENT_ID = '770e8400-e29b-41d4-a716-446655440002';

describe('payments security routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetRateLimitStore();
  });

  describe('POST /api/payments/checkout', () => {
    it('rejects non-UUID eventId with 400', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId: 'not-a-uuid',
          matchCount: 3,
          userEmail: 'guest@example.com',
        }),
      });

      const res = await checkoutPost(req);
      expect(res.status).toBe(400);
    });

    it('handles Stripe errors cleanly without ReferenceError or leaking raw internals', async () => {
      (fetchPublicEventById as jest.Mock).mockResolvedValue({
        id: VALID_EVENT_ID,
        name: 'Summer Gala',
        date: '2026-07-01',
        status: 'active',
        uploads: 5,
        qrCode: `/upload/${VALID_EVENT_ID}`,
        uploadExpiresAt: null,
        uploadMaxFilesTotal: null,
        uploadLinksEnabled: true,
        uploadPasscodeRequired: false,
      });

      (createServerSupabaseClient as jest.Mock).mockResolvedValue({
        auth: { getUser: jest.fn().mockResolvedValue({ data: { user: null } }) },
      });

      (getStripe as jest.Mock).mockReturnValue({
        checkout: {
          sessions: {
            create: jest.fn().mockRejectedValue(new Error('secret internal stripe error')),
          },
        },
      });

      const req = new NextRequest('http://localhost:3000/api/payments/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId: VALID_EVENT_ID,
          matchCount: 4,
          userEmail: 'guest@example.com',
        }),
      });

      const res = await checkoutPost(req);
      const body = await res.json();
      expect(res.status).toBe(500);
      expect(body.error).toBe('Failed to create checkout');
    });
  });

  describe('POST /api/payments/webhook', () => {
    it('upserts payment idempotently by stripe_id and marks linked claim as paid', async () => {
      const constructSpy = jest
        .spyOn(Stripe.webhooks, 'constructEvent')
        .mockReturnValue({
          id: 'evt_checkout_1',
          type: 'checkout.session.completed',
          data: {
            object: {
              id: 'cs_test_123456',
              mode: 'payment',
              amount_total: 431,
              currency: 'usd',
              payment_intent: 'pi_test_123',
              customer: 'cus_test_123',
              customer_email: 'buyer@example.com',
              metadata: {
                eventId: VALID_EVENT_ID,
                claimId: VALID_CLAIM_ID,
                userEmail: 'buyer@example.com',
              },
            },
          },
        } as unknown as Stripe.Event);

      const paymentsUpsert = jest.fn().mockResolvedValue({ error: null });
      const claimsUpdateEq2 = jest.fn().mockResolvedValue({ error: null });
      const claimsUpdateEq1 = jest.fn().mockReturnValue({ eq: claimsUpdateEq2 });
      const claimsUpdate = jest.fn().mockReturnValue({ eq: claimsUpdateEq1 });
      const claimsSelectMaybeSingle = jest.fn().mockResolvedValue({
        data: { id: VALID_CLAIM_ID, event_id: VALID_EVENT_ID },
        error: null,
      });

      (createServiceRoleClient as jest.Mock).mockReturnValue({
        from: jest.fn((table: string) => {
          if (table === 'claims') {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({ maybeSingle: claimsSelectMaybeSingle }),
              }),
              update: claimsUpdate,
            };
          }
          if (table === 'payments') {
            return { upsert: paymentsUpsert };
          }
          return {};
        }),
      });

      const req = new NextRequest('http://localhost:3000/api/payments/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 't=1,v1=sig' },
        body: '{}',
      });

      const res = await webhookPost(req);
      expect(res.status).toBe(200);
      expect(getStripeWebhookSecret).toHaveBeenCalled();
      expect(paymentsUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          claim_id: VALID_CLAIM_ID,
          event_id: VALID_EVENT_ID,
          stripe_id: 'cs_test_123456',
          status: 'succeeded',
        }),
        { onConflict: 'stripe_id' }
      );
      expect(claimsUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          payment_status: 'paid',
          stripe_checkout_session_id: 'cs_test_123456',
          download_token_nonce: expect.any(String),
          download_expires_at: expect.any(String),
          user_email: 'buyer@example.com',
        })
      );
      expect(inngest.send).toHaveBeenCalledWith({
        name: 'capme/claim.paid',
        data: { claimId: VALID_CLAIM_ID, eventId: VALID_EVENT_ID },
      });
      constructSpy.mockRestore();
    });

    it('reads Stripe v20 subscription period dates from items.data[0]', async () => {
      const startUnix = 1_750_000_000;
      const endUnix = 1_752_592_000;

      const constructSpy = jest
        .spyOn(Stripe.webhooks, 'constructEvent')
        .mockReturnValue({
          id: 'evt_sub_1',
          type: 'customer.subscription.updated',
          data: {
            object: {
              id: 'sub_test_1',
              customer: 'cus_test_1',
              status: 'active',
              cancel_at_period_end: false,
              items: {
                data: [
                  {
                    price: { id: 'price_pro' },
                    current_period_start: startUnix,
                    current_period_end: endUnix,
                  },
                ],
              },
            },
          },
        } as unknown as Stripe.Event);

      const subscriptionsUpsert = jest.fn().mockResolvedValue({ error: null });

      (createServiceRoleClient as jest.Mock).mockReturnValue({
        from: jest.fn((table: string) => {
          if (table === 'profiles') {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  single: jest.fn().mockResolvedValue({ data: { id: 'user-uuid-1' }, error: null }),
                }),
              }),
            };
          }
          if (table === 'subscriptions') {
            return { upsert: subscriptionsUpsert };
          }
          return {};
        }),
      });

      const req = new NextRequest('http://localhost:3000/api/payments/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 't=1,v1=sig' },
        body: '{}',
      });

      const res = await webhookPost(req);
      expect(res.status).toBe(200);
      expect(subscriptionsUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          stripe_subscription_id: 'sub_test_1',
          stripe_price_id: 'price_pro',
          current_period_start: new Date(startUnix * 1000).toISOString(),
          current_period_end: new Date(endUnix * 1000).toISOString(),
        }),
        { onConflict: 'stripe_subscription_id' }
      );
      constructSpy.mockRestore();
    });
  });

  describe('POST /api/payments/refund', () => {
    it('rejects non-numeric refund amounts with 400', async () => {
      (requireRole as jest.Mock).mockResolvedValue({
        ok: true,
        ctx: {
          user: { id: 'admin-1' },
          profile: { id: 'admin-1', role: 'admin', status: 'active', email: 'a@b.com' },
          supabase: {},
        },
      });

      const req = new NextRequest('http://localhost:3000/api/payments/refund', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ paymentId: VALID_PAYMENT_ID, amount: 'not-a-number' }),
      });

      const res = await refundPost(req);
      expect(res.status).toBe(400);
    });

    it('passes a deterministic Stripe idempotencyKey when creating a refund', async () => {
      (requireRole as jest.Mock).mockResolvedValue({
        ok: true,
        ctx: {
          user: { id: 'admin-1' },
          profile: { id: 'admin-1', role: 'admin', status: 'active', email: 'a@b.com' },
          supabase: {},
        },
      });

      (createServiceRoleClient as jest.Mock).mockReturnValue({});
      (fetchPaymentById as jest.Mock).mockResolvedValue({
        id: VALID_PAYMENT_ID,
        eventId: VALID_EVENT_ID,
        amount: 4.31,
        status: 'succeeded',
        stripePaymentIntentId: 'pi_test_999',
        stripeChargeId: 'ch_test_999',
      });

      const refundsCreate = jest.fn().mockResolvedValue({ id: 're_test_1' });
      (getStripe as jest.Mock).mockReturnValue({
        refunds: { create: refundsCreate },
      });

      const req = new NextRequest('http://localhost:3000/api/payments/refund', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ paymentId: VALID_PAYMENT_ID, amount: 2.0 }),
      });

      const res = await refundPost(req);
      expect(res.status).toBe(200);
      expect(refundsCreate).toHaveBeenCalledWith(
        { charge: 'ch_test_999', amount: 200 },
        { idempotencyKey: `refund:${VALID_PAYMENT_ID}:ch_test_999:200` }
      );
    });
  });

  describe('GET /api/payments/verify-session', () => {
    it('rejects malformed session_id and masks customer email on valid sessions', async () => {
      const badReq = new NextRequest(
        'http://localhost:3000/api/payments/verify-session?session_id=bad_id'
      );
      const badRes = await verifySessionGet(badReq);
      expect(badRes.status).toBe(400);

      (getStripe as jest.Mock).mockReturnValue({
        checkout: {
          sessions: {
            retrieve: jest.fn().mockResolvedValue({
              payment_status: 'paid',
              customer_email: 'alex.smith@example.com',
              metadata: { eventName: 'Launch Party', matchCount: '6' },
            }),
          },
        },
      });

      const goodReq = new NextRequest(
        'http://localhost:3000/api/payments/verify-session?session_id=cs_test_abc123XYZ'
      );
      const goodRes = await verifySessionGet(goodReq);
      const data = await goodRes.json();
      expect(goodRes.status).toBe(200);
      expect(data.email).toBe('a***@example.com');
    });
  });
});
