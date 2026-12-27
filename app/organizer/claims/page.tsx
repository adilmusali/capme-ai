"use client";

import { ClaimsManagementView } from '@/components/claims/claims-management-view';

const organizerCardClass =
  'bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20';

export default function OrganizerClaimsPage() {
  return (
    <ClaimsManagementView
      title="Photo Claims"
      description="Review and manage photo download claims for your events"
      claimsEndpoint="/api/organizer/claims"
      eventsEndpoint="/api/organizer/events"
      cardClassName={organizerCardClass}
      claimsListDescription="Photo download claims and their status"
    />
  );
}
