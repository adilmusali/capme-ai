import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { GET as authProfileGet } from '@/app/api/auth/profile/route';
import { GET as paymentCustomerGet } from '@/app/api/payments/customer/route';
import { POST as setupIntentPost } from '@/app/api/payments/setup-intent/route';
import { POST as webhookPost } from '@/app/api/payments/webhook/route';
import { GET as subscriptionGet } from '@/app/api/subscriptions/route';
import { POST as subscriptionCreatePost } from '@/app/api/subscriptions/create/route';
import { POST as subscriptionPortalPost } from '@/app/api/subscriptions/portal/route';
import { requireActiveUser } from '@/lib/api-auth';
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server';
import { getOrCreateStripeCustomer } from '@/lib/stripe-customer';
import { getStripe } from '@/lib/stripe';
import {
  fetchLatestSubscriptionByUserId,
  fetchSubscriptionByUserId,
} from '@/lib/subscriptions-api';

jest.mock('@/lib/api-auth', () => ({
  requireActiveUser: jest.fn(),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
  createServiceRoleClient: jest.fn(),
}));

jest.mock('@/lib/stripe-customer', () => ({
  getOrCreateStripeCustomer: jest.fn(),
}));

jest.mock('@/lib/stripe', () => ({
  getStripe: jest.fn(),
  getStripeWebhookSecret: jest.fn().mockReturnValue('whsec_test'),
  getAppBaseUrl: jest.fn().mockReturnValue('https://capme.test'),
}));

jest.mock('@/lib/subscriptions-api', () => ({
  fetchSubscriptionByUserId: jest.fn(),
  fetchLatestSubscriptionByUserId: jest.fn(),
}));

const USER_ID = '11111111-1111-4111-8111-111111111111';

function mockActiveUser() {
  (requireActiveUser as jest.Mock).mockResolvedValue({
    ok: true,
    ctx: {
      user: { id: USER_ID, email: 'user@example.com' },
      profile: { id: USER_ID, role: 'user', status: 'active', email: 'user@example.com' },
      supabase: {},
    },
  });
}

describe('auth profile, customer billing, subscriptions, and webhook edge cases', () => {
  const originalPriceId = process.env.STRIPE_SUBSCRIPTION_PRICE_ID;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.STRIPE_SUBSCRIPTION_PRICE_ID = 'price_pro_monthly';
  });

  afterAll(() => {
    if (originalPriceId === undefined) {
      delete process.env.STRIPE_SUBSCRIPTION_PRICE_ID;
    } else {
      process.env.STRIPE_SUBSCRIPTION_PRICE_ID = originalPriceId;
    }
  });

  describe('GET /api/auth/profile', () => {
    it('returns 401 when unauthenticated and returns role/status for suspended users', async () => {
      (createServerSupabaseClient as jest.Mock).mockResolvedValue({
        auth: { getUser: jest.fn().mockResolvedValue({ data: { user: null } }) },
      });

      const unauth = await authProfileGet();
      expect(unauth.status).toBe(401);

      (createServerSupabaseClient as jest.Mock).mockResolvedValue({
        auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: USER_ID } } }) },
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { role: 'organizer', status: 'suspended' },
                error: null,
              }),
            }),
          }),
        }),
      });

      const res = await authProfileGet();
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ role: 'organizer', status: 'suspended' });
    });
  });

  describe('customer and setup-intent routes', () => {
    it('returns Stripe customer ID and setup intent client secret for active users', async () => {
      (requireActiveUser as jest.Mock).mockResolvedValue({
        ok: false,
        response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      });
      expect((await paymentCustomerGet()).status).toBe(401);

      mockActiveUser();
      (getOrCreateStripeCustomer as jest.Mock).mockResolvedValue('cus_test_42');
      (getStripe as jest.Mock).mockReturnValue({
        setupIntents: {
          create: jest.fn().mockResolvedValue({ client_secret: 'seti_secret_42' }),
        },
      });

      const customerRes = await paymentCustomerGet();
      expect(customerRes.status).toBe(200);
      expect(await customerRes.json()).toEqual({ stripeCustomerId: 'cus_test_42' });

      const setupRes = await setupIntentPost();
      expect(setupRes.status).toBe(200);
      expect(await setupRes.json()).toEqual({ clientSecret: 'seti_secret_42' });
    });
  });

  describe('subscription routes', () => {
    it('returns latest subscription, blocks duplicate creation with 409, and creates checkout/portal sessions', async () => {
      mockActiveUser();
      (fetchLatestSubscriptionByUserId as jest.Mock).mockResolvedValue({
        id: 'sub_row_1',
        status: 'active',
      });

      const listRes = await subscriptionGet();
      expect(listRes.status).toBe(200);
      expect((await listRes.json()).id).toBe('sub_row_1');

      (fetchSubscriptionByUserId as jest.Mock).mockResolvedValue({ id: 'existing-sub' });
      const dupRes = await subscriptionCreatePost(
        new NextRequest('http://localhost:3000/api/subscriptions/create', { method: 'POST' })
      );
      expect(dupRes.status).toBe(409);

      (fetchSubscriptionByUserId as jest.Mock).mockResolvedValue(null);
      (getOrCreateStripeCustomer as jest.Mock).mockResolvedValue('cus_sub_1');
      (getStripe as jest.Mock).mockReturnValue({
        checkout: {
          sessions: {
            create: jest.fn().mockResolvedValue({ url: 'https://checkout.stripe.test/sub' }),
          },
        },
        billingPortal: {
          sessions: {
            create: jest.fn().mockResolvedValue({ url: 'https://billing.stripe.test/portal' }),
          },
        },
      });

      const createRes = await subscriptionCreatePost(
        new NextRequest('http://localhost:3000/api/subscriptions/create', { method: 'POST' })
      );
      expect(createRes.status).toBe(200);
      expect(await createRes.json()).toEqual({ url: 'https://checkout.stripe.test/sub' });

      const portalRes = await subscriptionPortalPost(
        new NextRequest('http://localhost:3000/api/subscriptions/portal', { method: 'POST' })
      );
      expect(portalRes.status).toBe(200);
      expect(await portalRes.json()).toEqual({ url: 'https://billing.stripe.test/portal' });
    });
  });

  describe('POST /api/payments/webhook edge cases', () => {
    it('rejects requests without a valid Stripe signature with 400', async () => {
      const noSigReq = new NextRequest('http://localhost:3000/api/payments/webhook', {
        method: 'POST',
        body: '{}',
      });
      expect((await webhookPost(noSigReq)).status).toBe(400);

      const constructSpy = jest
        .spyOn(Stripe.webhooks, 'constructEvent')
        .mockImplementation(() => {
          throw new Error('Signature verification failed');
        });

      const badSigReq = new NextRequest('http://localhost:3000/api/payments/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 't=1,v1=invalid' },
        body: '{}',
      });
      expect((await webhookPost(badSigReq)).status).toBe(400);
      constructSpy.mockRestore();
    });

    it('updates payment status on charge.refunded', async () => {
      const constructSpy = jest.spyOn(Stripe.webhooks, 'constructEvent').mockReturnValue({
        id: 'evt_refund_1',
        type: 'charge.refunded',
        data: {
          object: {
            id: 'ch_test_555',
            payment_intent: 'pi_test_555',
            amount: 431,
            amount_refunded: 431,
          },
        },
      } as unknown as Stripe.Event);

      const claimSelect = jest.fn().mockResolvedValue({
        data: [{ id: 'claim-refund-1', archive_path: 'claim-refund-1/archive.zip' }],
        error: null,
      });
      const claimIn = jest.fn().mockReturnValue({ select: claimSelect });
      const claimEq = jest.fn().mockResolvedValue({ error: null });
      const claimUpdate = jest.fn().mockReturnValue({ in: claimIn, eq: claimEq });
      const archiveRemove = jest.fn().mockResolvedValue({ error: null });
      const paymentUpdate = jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          select: jest.fn().mockResolvedValue({
            data: [{ claim_id: 'claim-refund-1' }],
            error: null,
          }),
        }),
      });
      (createServiceRoleClient as jest.Mock).mockReturnValue({
        storage: {
          from: jest.fn().mockReturnValue({ remove: archiveRemove }),
        },
        from: jest.fn((table: string) => {
          if (table === 'claims') {
            return { update: claimUpdate };
          }
          return { update: paymentUpdate };
        }),
      });

      const req = new NextRequest('http://localhost:3000/api/payments/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 't=1,v1=valid' },
        body: '{}',
      });

      const res = await webhookPost(req);
      expect(res.status).toBe(200);
      expect(paymentUpdate).toHaveBeenCalledWith({
        status: 'refunded',
        stripe_charge_id: 'ch_test_555',
      });
      expect(claimUpdate).toHaveBeenCalledWith({
        payment_status: 'refunded',
        download_token_nonce: null,
        download_expires_at: null,
      });
      expect(claimIn).toHaveBeenCalledWith('id', ['claim-refund-1']);
      expect(archiveRemove).toHaveBeenCalledWith(['claim-refund-1/archive.zip']);
      constructSpy.mockRestore();
    });
  });
});
