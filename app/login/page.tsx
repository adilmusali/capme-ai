"use client";

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LogIn } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ThemeToggle } from '@/components/theme-toggle';
import { GuestHeader } from '@/components/guest-header';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/auth-context';
import type { AppRole } from '@/lib/types';

type ProfileResponse = {
  role: string;
};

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

async function fetchProfileWithRetry(attempts = 3): Promise<ProfileResponse | null> {
  for (let attemptIndex = 0; attemptIndex < attempts; attemptIndex += 1) {
    const response = await fetch('/api/auth/profile', { cache: 'no-store', credentials: 'same-origin' });
    if (response.ok) {
      return response.json();
    }
    if (attemptIndex < attempts - 1) {
      await new Promise((resolve) => setTimeout(resolve, 300 * (attemptIndex + 1)));
    }
  }
  return null;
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
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <LogIn className="w-8 h-8 animate-pulse text-primary" />
          <p className="text-sm text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <GuestHeader right={<ThemeToggle />} />

      <div className="container mx-auto px-4 py-16">
        <div className="max-w-md mx-auto">
          <h1 className="text-3xl font-bold mb-1">Sign in</h1>
          <p className="text-muted-foreground mb-8">
            Access your dashboard. Admin and organizer accounts use this page.
          </p>

          <Card variant="elevated">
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
                  variant="brand"
                  disabled={isLoading}
                  className="w-full"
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
