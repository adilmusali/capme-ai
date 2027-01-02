"use client";

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { UserPlus, Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ThemeToggle } from '@/components/theme-toggle';
import { GuestHeader } from '@/components/guest-header';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/auth-context';
import type { AppRole } from '@/lib/types';

type SignupFormState = {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
};

const INITIAL_FORM_STATE: SignupFormState = {
  name: '',
  email: '',
  password: '',
  confirmPassword: '',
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

export default function SignupPage() {
  const router = useRouter();
  const { user, role, loading: authLoading } = useAuth();
  const [formData, setFormData] = useState<SignupFormState>(INITIAL_FORM_STATE);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [agreeToTerms, setAgreeToTerms] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const updateFormField =
    <Field extends keyof SignupFormState>(field: Field) =>
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const { value } = event.target;
      setFormData((previousFormData) => ({ ...previousFormData, [field]: value }));
    };

  // Redirect if already logged in
  useEffect(() => {
    if (authLoading) return;
    if (user && role) {
      redirectByRole(role, router);
    }
  }, [user, role, authLoading, router]);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name.trim() || !formData.email || !formData.password) {
      toast.error('Please fill in all required fields');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    if (formData.password.length < 8) {
      toast.error('Password must be at least 8 characters long');
      return;
    }

    if (!agreeToTerms) {
      toast.error('Please agree to the Terms & Conditions');
      return;
    }

    setIsLoading(true);

    try {
      const supabase = createClient();
      const fullName = formData.name.trim() || formData.email;

      const { data, error } = await supabase.auth.signUp({
        email: formData.email,
        password: formData.password,
        options: {
          data: { full_name: fullName },
        },
      });

      if (error) {
        toast.error(error.message || 'Signup failed. Please try again.');
        return;
      }

      if (!data.user) {
        toast.error('Signup failed. Please try again.');
        return;
      }

      // Email confirmation is disabled in Supabase; session is expected. If no session, fallback.
      if (!data.session) {
        toast.success('Account created. Please sign in.');
        router.replace('/login');
        return;
      }

      // Session exists; profile created by trigger with role = 'organizer'
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', data.user.id)
        .single();

      const userRole = (profile?.role as AppRole) ?? 'organizer';
      toast.success('Account created successfully! Welcome to Capme.ai!');
      redirectByRole(userRole, router);
    } catch {
      toast.error('Signup failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <UserPlus className="w-8 h-8 animate-pulse text-primary" />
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
          <h1 className="text-3xl font-bold mb-1">Create account</h1>
          <p className="text-muted-foreground mb-8">
            Join as an event organizer. Create events, share QR codes, and manage photo claims.
          </p>

          <Card variant="elevated">
            <CardContent className="pt-6">
              <form onSubmit={handleSignup} className="space-y-4">
                <div>
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    value={formData.name}
                    onChange={updateFormField('name')}
                    placeholder="Your name"
                    required
                  />
                  <p className="text-xs text-gray-500 mt-1.5">
                    As you&apos;d like it to appear in your account.
                  </p>
                </div>
                <div>
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={updateFormField('email')}
                    placeholder="you@example.com"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      value={formData.password}
                      onChange={updateFormField('password')}
                      placeholder="8+ characters"
                      className="pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 mt-1.5">
                    Must be at least 8 characters.
                  </p>
                </div>
                <div>
                  <Label htmlFor="confirmPassword">Confirm password</Label>
                  <div className="relative">
                    <Input
                      id="confirmPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={formData.confirmPassword}
                      onChange={updateFormField('confirmPassword')}
                      placeholder="Confirm your password"
                      className="pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div className="flex items-start space-x-2">
                  <Checkbox
                    id="terms"
                    checked={agreeToTerms}
                    onCheckedChange={(checked) => setAgreeToTerms(checked === true)}
                  />
                  <label htmlFor="terms" className="text-sm text-gray-600 dark:text-gray-300">
                    I agree to the{' '}
                    <Link href="/terms" className="text-purple-600 hover:underline">
                      Terms & Conditions
                    </Link>{' '}
                    and{' '}
                    <Link href="/privacy" className="text-purple-600 hover:underline">
                      Privacy Policy
                    </Link>
                  </label>
                </div>
                <Button
                  type="submit"
                  variant="brand"
                  disabled={isLoading}
                  className="w-full"
                  size="lg"
                >
                  {isLoading ? 'Creating account...' : 'Create account'}
                </Button>
              </form>

              <p className="mt-6 text-center text-sm text-gray-600 dark:text-gray-300">
                Already have an account?{' '}
                <Link href="/login" className="font-medium text-purple-600 hover:underline dark:text-purple-400">
                  Sign in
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