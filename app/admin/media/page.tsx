"use client";

import { MediaLibraryView } from '@/components/media/media-library-view';

export default function AdminMediaPage() {
  return (
    <MediaLibraryView
      title="Media Manager"
      description="View and manage uploaded photos and videos"
      eventsEndpoint="/api/admin/events"
      filterDescription="Filter media files by event, type, or search term"
      emptyFilterMessage="No media files match your current filters."
      emptyMessage="No media files have been uploaded yet."
    />
  );
}
