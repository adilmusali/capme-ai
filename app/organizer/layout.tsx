"use client";

import { OrganizerLayout } from '@/components/organizer-layout';
import { OrganizerModalsProvider } from '@/components/organizer-modals-context';

export default function OrganizerRouteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <OrganizerModalsProvider>
      <OrganizerLayout>{children}</OrganizerLayout>
    </OrganizerModalsProvider>
  );
}
