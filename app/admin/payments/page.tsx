"use client";

import { PaymentsHistoryView } from '@/components/payments/payments-history-view';

export default function AdminPaymentsPage() {
  return (
    <PaymentsHistoryView
      title="Payments"
      description="Platform payment history and revenue overview"
      paymentsEndpoint="/api/admin/payments"
      eventsEndpoint="/api/admin/events"
    />
  );
}
