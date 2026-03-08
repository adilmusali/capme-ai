"use client";

import { useState, useEffect, useRef } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import type { Stripe, StripeElements } from '@stripe/stripe-js';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CreditCard, Loader2, ArrowLeft, CheckCircle } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { getStripePublishableKey } from '@/lib/stripe-client';

export default function PaymentMethodsPage() {
  const router = useRouter();
  const [stripe, setStripe] = useState<Stripe | null>(null);
  const [elements, setElements] = useState<StripeElements | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const cardElementRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const key = getStripePublishableKey();
    if (!key) {
      setLoading(false);
      return;
    }
    loadStripe(key).then((s) => setStripe(s));
  }, []);

  useEffect(() => {
    if (!stripe) return;
    fetch('/api/payments/setup-intent', { method: 'POST' })
      .then((res) => {
        if (res.status === 401) {
          router.push('/login');
          return null;
        }
        if (!res.ok) throw new Error('Failed to create setup intent');
        return res.json();
      })
      .then((data: { clientSecret?: string } | null) => {
        if (data?.clientSecret) {
          setClientSecret(data.clientSecret);
          const els = stripe.elements({ clientSecret: data.clientSecret });
          setElements(els);
        }
      })
      .catch(() => toast.error('Failed to load form'))
      .finally(() => setLoading(false));
  }, [stripe, router]);

  useEffect(() => {
    if (!elements || !cardElementRef.current || !clientSecret) return;
    const card = elements.create('card', {
      style: {
        base: {
          fontSize: '16px',
          color: 'hsl(var(--foreground))',
          '::placeholder': { color: 'hsl(var(--muted-foreground))' },
        },
        invalid: { color: 'hsl(var(--destructive))' },
      },
    });
    card.mount(cardElementRef.current);
    return () => {
      card.unmount();
    };
  }, [elements, clientSecret]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements || !clientSecret) return;
    setSubmitting(true);
    try {
      const cardElement = elements.getElement('card');
      if (!cardElement) throw new Error('Card element not found');
      const { error } = await stripe.confirmCardSetup(clientSecret, {
        payment_method: { card: cardElement },
      });
      if (error) {
        toast.error(error.message ?? 'Failed to save card');
        setSubmitting(false);
        return;
      }
      setSuccess(true);
      toast.success('Payment method saved');
    } catch {
      toast.error('Something went wrong');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!getStripePublishableKey()) {
    return (
      <div className="container max-w-md mx-auto py-12 px-4">
        <Card>
          <CardHeader>
            <CardTitle>Payment methods</CardTitle>
            <CardDescription>Stripe is not configured. Add NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to enable.</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  if (success) {
    return (
      <div className="container max-w-md mx-auto py-12 px-4">
        <Card>
          <CardHeader>
            <div className="w-12 h-12 rounded-full bg-green-500/20 flex items-center justify-center mb-2">
              <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-400" />
            </div>
            <CardTitle>Card saved</CardTitle>
            <CardDescription>Your payment method has been added and can be used for future purchases.</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/account/payment-methods">
              <Button variant="outline">Add another card</Button>
            </Link>
            <Link href="/" className="ml-2">
              <Button>Back to home</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container max-w-md mx-auto py-12 px-4">
      <div className="flex items-center justify-between mb-6">
        <Link href="/" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back
        </Link>
        <Link href="/account/subscriptions" className="text-sm text-muted-foreground hover:text-foreground">
          Subscription
        </Link>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="w-5 h-5" />
            Payment methods
          </CardTitle>
          <CardDescription>
            Add a card to use for faster checkout. Your card is stored securely with Stripe.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Card details</label>
              <div
                ref={cardElementRef}
                className="rounded-md border border-input bg-background px-3 py-2 min-h-[40px]"
              />
            </div>
            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                'Save card'
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
