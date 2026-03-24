'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/contexts/auth-context';
import { AlertCircle } from 'lucide-react';

export default function AccountSuspendedPage() {
  const { signOut } = useAuth();

  return (
    <div className="container mx-auto max-w-lg px-4 py-16">
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/30">
            <AlertCircle className="h-6 w-6 text-amber-600 dark:text-amber-400" aria-hidden />
          </div>
          <CardTitle>Account access restricted</CardTitle>
          <CardDescription>
            Your account is not active. You cannot use billing or account settings until an administrator
            restores access.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button variant="outline" asChild>
            <Link href="/">Back to home</Link>
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              await signOut();
            }}
          >
            Sign out
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
