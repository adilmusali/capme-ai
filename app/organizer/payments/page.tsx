"use client";

import { PaymentsHistoryView } from '@/components/payments/payments-history-view';

const organizerCardClass =
  'bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20';

export default function OrganizerPaymentsPage() {
  return (
    <PaymentsHistoryView
      title="Payments"
      description="Revenue and payment history for your events"
      paymentsEndpoint="/api/organizer/payments"
      eventsEndpoint="/api/organizer/events"
      cardClassName={organizerCardClass}
    />
  );
}
