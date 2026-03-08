"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/auth-context';
import { LogIn } from 'lucide-react';

/**
 * /admin - Redirect handler:
 * - Not logged in → /login
 * - Admin → /admin/dashboard
 * - Organizer → /organizer/dashboard
 * - Other → /
 */
export default function AdminPage() {
  const router = useRouter();
  const { user, role, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!user || !role) {
      router.replace('/login');
      return;
    }
    if (role === 'admin') {
      router.replace('/admin/dashboard');
      return;
    }
    if (role === 'organizer') {
      router.replace('/organizer/dashboard');
      return;
    }
    router.replace('/');
  }, [user, role, loading, router]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900 flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <LogIn className="w-8 h-8 animate-pulse text-purple-500" />
        <p className="text-sm text-gray-500">Redirecting...</p>
      </div>
    </div>
  );
}
