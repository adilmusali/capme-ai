"use client";

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, CreditCard, Loader2, Calendar, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import type { Subscription } from '@/lib/types';

export default function SubscriptionsPage() {
  return (
    <Suspense fallback={null}>
      <SubscriptionsPageInner />
    </Suspense>
  );
}

function SubscriptionsPageInner() {
  const searchParams = useSearchParams();
  const [subscription, setSubscription] = useState<Subscription | null | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);

  useEffect(() => {
    fetch('/api/subscriptions')
      .then((res) => {
        if (res.status === 401) window.location.href = '/login';
        return res.json();
      })
      .then((data) => {
        setSubscription(data === null ? null : data);
      })
      .catch(() => toast.error('Failed to load subscription'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (searchParams.get('success') === '1') {
      toast.success('Subscription activated');
      setSubscription(undefined);
      fetch('/api/subscriptions').then((r) => r.json()).then(setSubscription);
    }
    if (searchParams.get('canceled') === '1') {
      toast.error('Checkout canceled');
    }
  }, [searchParams]);

  const handleSubscribe = () => {
    setCreating(true);
    fetch('/api/subscriptions/create', { method: 'POST' })
      .then((res) => res.json())
      .then((data) => {
        if (data.url) {
          window.location.href = data.url;
          return;
        }
        throw new Error(data.error || 'Failed to start checkout');
      })
      .catch((err) => {
        toast.error(err.message ?? 'Failed to start checkout');
        setCreating(false);
      });
  };

  const handleManageBilling = () => {
    setOpeningPortal(true);
    fetch('/api/subscriptions/portal', { method: 'POST' })
      .then((res) => res.json())
      .then((data) => {
        if (data.url) {
          window.location.href = data.url;
          return;
        }
        throw new Error(data.error || 'Failed to open portal');
      })
      .catch((err) => {
        toast.error(err.message ?? 'Failed to open billing portal');
        setOpeningPortal(false);
      });
  };

  const isActive = subscription && ['active', 'trialing'].includes(subscription.status);
  const isCanceled = subscription?.cancelAtPeriodEnd || subscription?.status === 'canceled';

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="container max-w-lg mx-auto py-12 px-4">
      <Link
        href="/"
        className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground mb-6"
      >
        <ArrowLeft className="w-4 h-4 mr-2" />
        Back to home
      </Link>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="w-5 h-5" />
            Subscription
          </CardTitle>
          <CardDescription>
            Manage your plan and billing
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {!subscription ? (
            <>
              <p className="text-sm text-muted-foreground">
                You don&apos;t have an active subscription. Subscribe to get access to premium features.
              </p>
              <Button
                onClick={handleSubscribe}
                disabled={creating}
                className="w-full"
              >
                {creating ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Redirecting to checkout...
                  </>
                ) : (
                  'Subscribe now'
                )}
              </Button>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Status</span>
                <Badge
                  variant={isActive ? 'default' : 'secondary'}
                  className={
                    isActive
                      ? 'bg-green-600'
                      : subscription.status === 'canceled'
                        ? 'bg-gray-500'
                        : 'bg-yellow-600'
                  }
                >
                  {subscription.status}
                </Badge>
              </div>
              {subscription.currentPeriodEnd && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Calendar className="w-4 h-4 shrink-0" />
                  {isCanceled ? (
                    <span>Access until {formatDate(subscription.currentPeriodEnd)}</span>
                  ) : (
                    <span>Current period ends {formatDate(subscription.currentPeriodEnd)}</span>
                  )}
                </div>
              )}
              {subscription.cancelAtPeriodEnd && (
                <p className="text-sm text-amber-600 dark:text-amber-400">
                  Your subscription will not renew. You&apos;ll keep access until the end of the billing period.
                </p>
              )}
              <Button
                onClick={handleManageBilling}
                disabled={openingPortal}
                variant="outline"
                className="w-full"
              >
                {openingPortal ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <ExternalLink className="w-4 h-4 mr-2" />
                )}
                Manage billing & subscription
              </Button>
              {!isActive && (
                <Button onClick={handleSubscribe} disabled={creating} className="w-full">
                  {creating ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Redirecting...
                    </>
                  ) : (
                    'Subscribe again'
                  )}
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground mt-4 text-center">
        Billing is powered by Stripe. You can update payment methods and cancel anytime from the billing portal.
      </p>
      <div className="text-center mt-4">
        <Link href="/account/payment-methods" className="text-sm text-muted-foreground hover:text-foreground">
          Manage payment methods
        </Link>
      </div>
    </div>
  );
}
