"use client";

import { MediaLibraryView } from '@/components/media/media-library-view';
import { useOrganizerShell } from '@/components/organizer-layout';

export default function OrganizerMediaPage() {
  const { refreshOrganizerShell } = useOrganizerShell();

  return (
    <MediaLibraryView
      title="Media Library"
      description="View and manage photos and videos from your events"
      eventsEndpoint="/api/organizer/events"
      filterDescription="Filter by event, type, or search"
      onMediaDeleted={refreshOrganizerShell}
    />
  );
}
