"use client";

import { useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';

export default function OrganizerEventDetailRedirect() {
  const router = useRouter();
  const params = useParams();
  const id = params?.id as string | undefined;

  useEffect(() => {
    if (id) {
      router.replace(`/organizer/events?view=${encodeURIComponent(id)}`);
    } else {
      router.replace('/organizer/events');
    }
  }, [id, router]);

  return null;
}
