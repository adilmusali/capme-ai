"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function OrganizerCreateEventRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/organizer/events?create=1');
  }, [router]);

  return null;
}
