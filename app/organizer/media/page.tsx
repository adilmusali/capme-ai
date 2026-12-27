"use client";

import { MediaLibraryView } from '@/components/media/media-library-view';
import { useOrganizerShell } from '@/components/organizer-layout';

const organizerCardClass =
  'bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20';

export default function OrganizerMediaPage() {
  const { refreshOrganizerShell } = useOrganizerShell();

  return (
    <MediaLibraryView
      title="Media Library"
      description="View and manage photos and videos from your events"
      eventsEndpoint="/api/organizer/events"
      filterDescription="Filter by event, type, or search"
      cardClassName={organizerCardClass}
      onMediaDeleted={refreshOrganizerShell}
    />
  );
}
