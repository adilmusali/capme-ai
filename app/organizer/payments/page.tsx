"use client";

import { PaymentsHistoryView } from '@/components/payments/payments-history-view';

export default function OrganizerPaymentsPage() {
  return (
    <PaymentsHistoryView
      title="Payments"
      description="Revenue and payment history for your events"
      paymentsEndpoint="/api/organizer/payments"
      eventsEndpoint="/api/organizer/events"
    />
  );
}
