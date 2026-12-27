"use client";

import { usePathname } from 'next/navigation';
import { AdminLayout } from '@/components/admin-layout';

export default function AdminRouteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  // Keep the /admin redirect page free of the admin shell while redirecting.
  if (pathname === '/admin') {
    return <>{children}</>;
  }

  return <AdminLayout>{children}</AdminLayout>;
}
