"use client";

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  CreditCard,
  Download,
  ArrowLeft,
  Shield,
  CheckCircle,
  Package,
  Loader2,
  Mail,
} from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ThemeToggle } from '@/components/theme-toggle';
import { GuestHeader } from '@/components/guest-header';
import {
  COLLECTION_PRICE_CENTS,
  PROCESSING_FEE_CENTS,
  TOTAL_CHECKOUT_CENTS,
  formatCents,
  resolveMediaCounts,
} from '@/lib/pricing';

interface VerifiedPaymentData {
  claimId: string | null;
  eventName: string;
  matchCount: number;
  email: string;
  archiveStatus?: string | null;
  downloadExpiresAt?: string | null;
  emailSent?: boolean;
}

export default function PaymentPage() {
  return (
    <Suspense fallback={null}>
      <PaymentPageInner />
    </Suspense>
  );
}

function PaymentPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentCompleted, setPaymentCompleted] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [successData, setSuccessData] = useState<VerifiedPaymentData | null>(null);
  const [archiveBuilding, setArchiveBuilding] = useState(false);

  const eventId = searchParams.get('event') || '';
  const claimId = searchParams.get('claimId') || '';
  const eventName = searchParams.get('eventName') || 'Event';
  const matchCount = parseInt(searchParams.get('matches') || '0', 10) || 0;
  const photosParam = searchParams.get('photos');
  const videosParam = searchParams.get('videos');
  const successParam = searchParams.get('success');
  const sessionId = searchParams.get('session_id');
  const canceled = searchParams.get('canceled');

  const { photoCount, videoCount } = resolveMediaCounts(
    matchCount,
    photosParam !== null ? parseInt(photosParam, 10) : undefined,
    videosParam !== null ? parseInt(videosParam, 10) : undefined
  );

  useEffect(() => {
    if (!eventId || matchCount === 0) {
      if (!successParam && !sessionId) router.push('/find-photos');
    }
  }, [eventId, matchCount, successParam, sessionId, router]);

  useEffect(() => {
    if (successParam === '1' && sessionId && !paymentCompleted && !verifying) {
      setVerifying(true);
      fetch(`/api/payments/verify-session?session_id=${encodeURIComponent(sessionId)}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.verified && data.paid) {
            setPaymentCompleted(true);
            setSuccessData({
              claimId: typeof data.claimId === 'string' && data.claimId ? data.claimId : null,
              eventName: data.eventName || eventName,
              matchCount: data.matchCount || matchCount,
              email: data.email || '',
              archiveStatus: typeof data.archiveStatus === 'string' ? data.archiveStatus : null,
              downloadExpiresAt:
                typeof data.downloadExpiresAt === 'string' ? data.downloadExpiresAt : null,
              emailSent: Boolean(data.emailSent),
            });
            if (data.archiveStatus === 'building') {
              setArchiveBuilding(true);
            }
            toast.success('Payment successful!');
          } else if (data.refunded) {
            toast.error('This payment has been refunded and download access was revoked.');
          }
        })
        .catch(() => toast.error('Could not verify payment'))
        .finally(() => setVerifying(false));
    }
  }, [successParam, sessionId, paymentCompleted, verifying, eventName, matchCount]);

  useEffect(() => {
    if (!paymentCompleted || !archiveBuilding || !successData?.claimId || !sessionId) return;
    let cancelled = false;
    const timer = setInterval(() => {
      fetch(
        `/api/claims/${encodeURIComponent(successData.claimId!)}/download?session_id=${encodeURIComponent(sessionId)}&format=json`
      )
        .then((res) => res.json())
        .then((data) => {
          if (!cancelled && data.status === 'ready') {
            setArchiveBuilding(false);
            setSuccessData((prev) =>
              prev
                ? {
                    ...prev,
                    archiveStatus: 'ready',
                    downloadExpiresAt: data.downloadExpiresAt ?? prev.downloadExpiresAt,
                  }
                : prev
            );
          }
        })
        .catch(() => {});
    }, 2000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [paymentCompleted, archiveBuilding, successData?.claimId, sessionId]);

  useEffect(() => {
    if (canceled === '1') {
      toast.error('Payment was canceled');
    }
  }, [canceled]);

  const handlePayment = async () => {
    if (!email) {
      toast.error('Please enter your email address');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Please enter a valid email address');
      return;
    }

    setIsProcessing(true);

    try {
      const payload: Record<string, unknown> = {
        eventId,
        matchCount,
        userEmail: email.trim(),
      };
      if (claimId) {
        payload.claimId = claimId;
      }

      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Checkout failed');
      }

      if (data.url) {
        window.location.href = data.url;
        return;
      }
      throw new Error('No checkout URL returned');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Payment failed. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  if (verifying) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
        <GuestHeader right={<ThemeToggle />} />
        <div className="container mx-auto px-4 py-16">
          <div className="max-w-2xl mx-auto text-center">
            <div className="w-16 h-16 mx-auto mb-6 rounded-full border-4 border-purple-200 border-t-purple-600 animate-spin" />
            <p className="text-gray-600 dark:text-gray-300">Verifying your payment...</p>
          </div>
        </div>
      </div>
    );
  }

  if (paymentCompleted) {
    const displayEmail = successData?.email || '';
    const displayMatchCount = successData?.matchCount ?? matchCount;
    const downloadUrl =
      successData?.claimId && sessionId
        ? `/api/claims/${encodeURIComponent(successData.claimId)}/download?session_id=${encodeURIComponent(sessionId)}`
        : null;

    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
        <GuestHeader right={<ThemeToggle />} />
        <div className="container mx-auto px-4 py-16">
          <div className="max-w-2xl mx-auto text-center">
            <div className="w-20 h-20 mx-auto mb-8 rounded-full bg-gradient-to-r from-green-400 to-green-600 flex items-center justify-center">
              <CheckCircle className="w-12 h-12 text-white" />
            </div>

            <Card className="glass-effect border-0 mb-8">
              <CardHeader>
                <CardTitle className="text-3xl font-bold mb-4">Payment Successful!</CardTitle>
                <CardDescription className="text-lg">
                  Your purchase for {successData?.eventName || decodeURIComponent(eventName)} is confirmed
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="bg-gradient-to-r from-purple-100 to-cyan-100 dark:from-purple-900/20 dark:to-cyan-900/20 rounded-lg p-6 space-y-4">
                  <p className="text-sm text-gray-700 dark:text-gray-200">
                    {downloadUrl ? (
                      <>
                        Your archive with {displayMatchCount} matched file
                        {displayMatchCount === 1 ? '' : 's'} is ready to download immediately.
                      </>
                    ) : (
                      <>
                        Your Stripe payment is confirmed
                        {displayEmail ? ` for ${displayEmail}` : ''}. Keep your Stripe receipt for
                        reference.
                      </>
                    )}
                  </p>
                  {downloadUrl && (
                    <a href={downloadUrl} className="inline-block">
                      <Button
                        size="lg"
                        disabled={archiveBuilding}
                        className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
                      >
                        {archiveBuilding ? (
                          <>
                            <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                            Preparing High-Res ZIP…
                          </>
                        ) : (
                          <>
                            <Download className="w-5 h-5 mr-2" />
                            Download ZIP Now
                          </>
                        )}
                      </Button>
                    </a>
                  )}
                  {displayEmail && (
                    <p className="text-xs text-gray-600 dark:text-gray-300 flex items-center justify-center gap-1.5">
                      <Mail className="w-3.5 h-3.5" />
                      {successData?.emailSent
                        ? `A backup download link was emailed to ${displayEmail}.`
                        : `Your receipt and backup download link will be emailed to ${displayEmail}.`}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4 text-center">
                  <div className="bg-white dark:bg-gray-800 rounded-lg p-4">
                    <Package className="w-8 h-8 mx-auto mb-2 text-purple-500" />
                    <div className="text-2xl font-bold">{displayMatchCount}</div>
                    <div className="text-sm text-gray-500">Files Included</div>
                  </div>
                  <div className="bg-white dark:bg-gray-800 rounded-lg p-4">
                    <Download className="w-8 h-8 mx-auto mb-2 text-cyan-500" />
                    <div className="text-2xl font-bold">ZIP</div>
                    <div className="text-sm text-gray-500">Download Format</div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link href="/find-photos">
                <Button variant="outline" size="lg">
                  Find More Photos
                </Button>
              </Link>
              <Link href="/">
                <Button variant="ghost" className="text-gray-500">
                  Back to Homepage
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <GuestHeader right={<ThemeToggle />} />

      <div className="container mx-auto px-4 py-8">
        <div className="max-w-4xl mx-auto">
          <Link href="/find-photos">
            <Button variant="outline" className="mb-6">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Search Results
            </Button>
          </Link>

          <div className="grid lg:grid-cols-2 gap-8">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Package className="w-5 h-5" />
                  Order Summary
                </CardTitle>
                <CardDescription>
                  Your personalized photo collection from {decodeURIComponent(eventName)}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="bg-gradient-to-r from-purple-100 to-cyan-100 dark:from-purple-900/20 dark:to-cyan-900/20 rounded-lg p-4">
                  <h3 className="font-semibold mb-2">{decodeURIComponent(eventName)}</h3>
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    {matchCount} matched {matchCount === 1 ? 'file' : 'files'} containing your face
                  </p>
                </div>

                <div>
                  <h4 className="font-medium mb-3">What&apos;s Included:</h4>
                  <ul className="space-y-2 text-sm">
                    <li className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-500" />
                      High-resolution photos ({photoCount} {photoCount === 1 ? 'file' : 'files'})
                    </li>
                    {videoCount > 0 && (
                      <li className="flex items-center gap-2">
                        <CheckCircle className="w-4 h-4 text-green-500" />
                        Videos ({videoCount} {videoCount === 1 ? 'file' : 'files'})
                      </li>
                    )}
                    <li className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-500" />
                      Packaged in a single ZIP download
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-500" />
                      Direct download immediately after Stripe checkout
                    </li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <Separator />
                  <div className="flex justify-between">
                    <span>Photo Collection</span>
                    <span>{formatCents(COLLECTION_PRICE_CENTS)}</span>
                  </div>
                  <div className="flex justify-between text-sm text-gray-500">
                    <span>Processing Fee</span>
                    <span>{formatCents(PROCESSING_FEE_CENTS)}</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between font-bold text-lg">
                    <span>Total</span>
                    <span>{formatCents(TOTAL_CHECKOUT_CENTS)}</span>
                  </div>
                </div>

                <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4 flex items-start gap-3">
                  <Shield className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
                  <div className="text-sm">
                    <p className="font-medium text-blue-900 dark:text-blue-100 mb-1">
                      Secure & Private
                    </p>
                    <p className="text-blue-700 dark:text-blue-300">
                      Payments are processed securely by Stripe.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5" />
                  Payment Details
                </CardTitle>
                <CardDescription>
                  Enter your email to continue to secure Stripe checkout
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div>
                  <Label htmlFor="email">Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="your@email.com"
                    required
                    disabled={isProcessing}
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Used for your Stripe receipt. You&apos;ll enter card details on Stripe&apos;s
                    hosted checkout page.
                  </p>
                </div>

                <Button
                  onClick={() => void handlePayment()}
                  disabled={isProcessing || !email}
                  className="w-full bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
                  size="lg"
                >
                  {isProcessing ? (
                    <>
                      <CreditCard className="w-5 h-5 mr-2 animate-pulse" />
                      Redirecting to checkout...
                    </>
                  ) : (
                    <>
                      <Download className="w-5 h-5 mr-2" />
                      Pay {formatCents(TOTAL_CHECKOUT_CENTS)} & Download
                    </>
                  )}
                </Button>

                <div className="flex items-center justify-center gap-4 pt-4">
                  <Badge variant="outline" className="text-xs">
                    <Shield className="w-3 h-3 mr-1" />
                    SSL Secured
                  </Badge>
                  <Badge variant="outline" className="text-xs">
                    Stripe Powered
                  </Badge>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
