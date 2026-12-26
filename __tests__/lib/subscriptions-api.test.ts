import { mapRowToSubscription } from '@/lib/subscriptions-api';
import type { Database } from '@/lib/supabase';

type SubscriptionRow = Database['public']['Tables']['subscriptions']['Row'];

describe('subscriptions-api', () => {
  describe('mapRowToSubscription', () => {
    it('maps a subscription row to Subscription', () => {
      const row: SubscriptionRow = {
        id: 'sub-1',
        user_id: 'user-1',
        stripe_subscription_id: 'sub_stripe_1',
        stripe_price_id: 'price_xxx',
        stripe_customer_id: 'cus_xxx',
        status: 'active',
        current_period_start: '2024-01-01T00:00:00Z',
        current_period_end: '2024-02-01T00:00:00Z',
        cancel_at_period_end: false,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };
      const sub = mapRowToSubscription(row);
      expect(sub.id).toBe('sub-1');
      expect(sub.userId).toBe('user-1');
      expect(sub.stripeSubscriptionId).toBe('sub_stripe_1');
      expect(sub.stripePriceId).toBe('price_xxx');
      expect(sub.status).toBe('active');
      expect(sub.currentPeriodEnd).toBe('2024-02-01T00:00:00Z');
      expect(sub.cancelAtPeriodEnd).toBe(false);
    });

    it('normalizes unknown status to active', () => {
      const row: SubscriptionRow = {
        id: 'sub-2',
        user_id: 'user-2',
        stripe_subscription_id: 'sub_stripe_2',
        stripe_price_id: null,
        stripe_customer_id: null,
        status: 'weird_status',
        current_period_start: null,
        current_period_end: null,
        cancel_at_period_end: true,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };
      const sub = mapRowToSubscription(row);
      expect(sub.status).toBe('active');
      expect(sub.cancelAtPeriodEnd).toBe(true);
    });
  });
});
