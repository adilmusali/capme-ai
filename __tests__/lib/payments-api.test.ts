import { mapRowToPayment } from '@/lib/payments-api';

describe('payments-api', () => {
  describe('mapRowToPayment', () => {
    it('maps a succeeded payment row to Payment', () => {
      const row = {
        id: 'pay-1',
        claim_id: 'claim-1',
        event_id: 'evt-1',
        amount: 4.31,
        stripe_id: 'cs_xxx',
        stripe_payment_intent_id: 'pi_xxx',
        stripe_charge_id: null,
        stripe_subscription_id: null,
        stripe_customer_id: 'cus_xxx',
        status: 'succeeded',
        payment_type: 'one_time',
        currency: 'usd',
        user_email: 'user@example.com',
        created_at: '2024-01-15T12:00:00Z',
        events: { name: 'Test Event' },
      };
      const payment = mapRowToPayment(row);
      expect(payment.id).toBe('pay-1');
      expect(payment.claimId).toBe('claim-1');
      expect(payment.eventId).toBe('evt-1');
      expect(payment.eventName).toBe('Test Event');
      expect(payment.amount).toBe(4.31);
      expect(payment.status).toBe('succeeded');
      expect(payment.paymentType).toBe('one_time');
      expect(payment.currency).toBe('usd');
      expect(payment.userEmail).toBe('user@example.com');
      expect(payment.stripePaymentIntentId).toBe('pi_xxx');
    });

    it('normalizes unknown status to pending', () => {
      const row = {
        id: 'pay-2',
        claim_id: null,
        event_id: 'evt-2',
        amount: 10,
        stripe_id: '',
        stripe_payment_intent_id: null,
        stripe_charge_id: null,
        stripe_subscription_id: null,
        stripe_customer_id: null,
        status: 'unknown_status',
        payment_type: 'one_time',
        currency: 'usd',
        user_email: null,
        created_at: '2024-01-01T00:00:00Z',
        events: null,
      };
      const payment = mapRowToPayment(row);
      expect(payment.status).toBe('pending');
      expect(payment.eventName).toBeUndefined();
    });

    it('maps refunded status', () => {
      const row = {
        id: 'pay-3',
        claim_id: null,
        event_id: 'evt-3',
        amount: 4.31,
        stripe_id: 'cs_yyy',
        stripe_payment_intent_id: 'pi_yyy',
        stripe_charge_id: null,
        stripe_subscription_id: null,
        stripe_customer_id: null,
        status: 'refunded',
        payment_type: 'one_time',
        currency: 'usd',
        user_email: 'refunded@example.com',
        created_at: '2024-01-20T00:00:00Z',
        events: { name: 'Event' },
      };
      const payment = mapRowToPayment(row);
      expect(payment.status).toBe('refunded');
    });
  });
});
