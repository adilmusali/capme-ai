"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function OrganizerGenerateQRRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/organizer/qr-codes?generateQR=1');
  }, [router]);

  return null;
}
