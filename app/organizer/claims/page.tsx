"use client";

import { ClaimsManagementView } from '@/components/claims/claims-management-view';

export default function OrganizerClaimsPage() {
  return (
    <ClaimsManagementView
      title="Photo Claims"
      description="Review and manage photo download claims for your events"
      claimsEndpoint="/api/organizer/claims"
      eventsEndpoint="/api/organizer/events"
      claimsListDescription="Photo download claims and their status"
    />
  );
}
