"use client";

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Camera, LogIn } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ThemeToggle } from '@/components/theme-toggle';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/auth-context';
import type { AppRole } from '@/lib/types';

function redirectByRole(role: AppRole, router: ReturnType<typeof useRouter>) {
  switch (role) {
    case 'admin':
      router.replace('/admin/dashboard');
      break;
    case 'organizer':
      router.replace('/organizer/dashboard');
      break;
    case 'user':
      router.replace('/find-photos');
      break;
    default:
      router.replace('/');
  }
}

export default function LoginPage() {
  const router = useRouter();
  const { user, role, loading: authLoading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Redirect if already logged in
  useEffect(() => {
    if (authLoading) return;
    if (user && role) {
      redirectByRole(role, router);
    }
  }, [user, role, authLoading, router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email || !password) {
      toast.error('Please enter both email and password');
      return;
    }

    setIsLoading(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });

      if (error) {
        toast.error(error.message || 'Invalid login credentials');
        return;
      }

      if (!data.user) {
        toast.error('Login failed. Please try again.');
        return;
      }

      toast.success('Welcome back!');

      // Fetch profile from server (reads session from cookies) - more reliable
      // than client-side fetch which can have RLS/timing issues.
      const fetchProfileWithRetry = async (attempts = 3): Promise<{ role: string } | null> => {
        for (let i = 0; i < attempts; i++) {
          const res = await fetch('/api/auth/profile', { cache: 'no-store', credentials: 'same-origin' });
          if (res.ok) return res.json();
          if (i < attempts - 1) await new Promise((r) => setTimeout(r, 300 * (i + 1)));
        }
        return null;
      };

      const profile = await fetchProfileWithRetry();
      if (profile?.role) {
        const userRole = (profile.role as AppRole) ?? 'user';
        redirectByRole(userRole, router);
        return;
      }

      // Fallback: let useEffect redirect when AuthProvider has the profile
    } catch {
      toast.error('Login failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <LogIn className="w-8 h-8 animate-pulse text-purple-500" />
          <p className="text-sm text-gray-500">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <header className="container mx-auto px-4 py-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500 to-cyan-500 flex items-center justify-center">
              <Camera className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-bold bg-gradient-to-r from-purple-600 to-cyan-600 bg-clip-text text-transparent">
              Capme.ai
            </span>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <div className="container mx-auto px-4 py-16">
        <div className="max-w-md mx-auto">
          <h1 className="text-3xl font-bold mb-1">Sign in</h1>
          <p className="text-gray-600 dark:text-gray-300 mb-8">
            Access your dashboard. Admin and organizer accounts use this page.
          </p>

          <Card>
            <CardContent className="pt-6">
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                  />
                  <p className="text-xs text-gray-500 mt-1.5">
                    Use the email and password you used when you signed up.
                  </p>
                </div>
                <Button
                  type="submit"
                  disabled={isLoading}
                  className="w-full bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
                  size="lg"
                >
                  {isLoading ? 'Signing in...' : 'Sign in'}
                </Button>
              </form>

              {process.env.NODE_ENV === 'development' && (
                <p className="mt-4 text-xs text-amber-700 dark:text-amber-300">
                  Dev: Create users in Supabase → Auth; set role in public.profiles.
                </p>
              )}

              <p className="mt-6 text-center text-sm text-gray-600 dark:text-gray-300">
                Don&apos;t have an account?{' '}
                <Link href="/signup" className="font-medium text-purple-600 hover:underline dark:text-purple-400">
                  Sign up
                </Link>
              </p>
            </CardContent>
          </Card>

          <p className="mt-6 text-center">
            <Link href="/" className="text-sm text-gray-500 hover:text-gray-700 dark:hover:text-gray-400">
              Back to home
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
