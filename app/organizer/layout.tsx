"use client";

import { OrganizerModalsProvider } from '@/components/organizer-modals-context';

export default function OrganizerRouteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <OrganizerModalsProvider>{children}</OrganizerModalsProvider>;
}
