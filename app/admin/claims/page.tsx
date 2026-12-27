"use client";

import { ClaimsManagementView } from '@/components/claims/claims-management-view';

export default function AdminClaimsPage() {
  return (
    <ClaimsManagementView
      title="Claims Management"
      description="Review and manage photo download claims"
      claimsEndpoint="/api/admin/claims"
      eventsEndpoint="/api/admin/events"
      claimsListDescription="Recent photo download claims and their status"
    />
  );
}
