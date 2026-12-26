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
  Mail,
  Package
} from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ThemeToggle } from '@/components/theme-toggle';
import { GuestHeader } from '@/components/guest-header';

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
  const [successData, setSuccessData] = useState<{ eventName: string; matchCount: number; email: string } | null>(null);
  
  const eventId = searchParams.get('event') || '';
  const eventName = searchParams.get('eventName') || 'Event';
  const matchCount = parseInt(searchParams.get('matches') || '0');
  const successParam = searchParams.get('success');
  const sessionId = searchParams.get('session_id');
  const canceled = searchParams.get('canceled');
  
  const price = 3.99;
  const tax = 0.32;
  const total = price + tax;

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
              eventName: data.eventName || eventName,
              matchCount: data.matchCount || matchCount,
              email: data.email || email,
            });
            toast.success('Payment successful!');
          }
        })
        .catch(() => toast.error('Could not verify payment'))
        .finally(() => setVerifying(false));
    }
  }, [successParam, sessionId, paymentCompleted, verifying, eventName, matchCount, email]);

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
      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId,
          eventName: decodeURIComponent(eventName),
          matchCount,
          userEmail: email,
        }),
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
    const displayEmail = successData?.email || email;
    const displayMatchCount = successData?.matchCount ?? matchCount;

    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
        <GuestHeader right={<ThemeToggle />} />
        <div className="container mx-auto px-4 py-16">
          <div className="max-w-2xl mx-auto text-center">
            <div className="w-20 h-20 mx-auto mb-8 rounded-full bg-gradient-to-r from-green-400 to-green-600 flex items-center justify-center animate-pulse">
              <CheckCircle className="w-12 h-12 text-white" />
            </div>

            <Card className="glass-effect border-0 mb-8">
              <CardHeader>
                <CardTitle className="text-3xl font-bold mb-4">
                  Payment Successful!
                </CardTitle>
                <CardDescription className="text-lg">
                  Your photos are being prepared for download
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="bg-gradient-to-r from-purple-100 to-cyan-100 dark:from-purple-900/20 dark:to-cyan-900/20 rounded-lg p-6">
                  <div className="flex items-center gap-3 mb-4">
                    <Mail className="w-5 h-5 text-purple-600" />
                    <h3 className="font-semibold">Check Your Email</h3>
                  </div>
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    {displayEmail ? (
                      <>
                        We&apos;ve sent a download link to <strong>{displayEmail}</strong>.
                        The ZIP file contains all {displayMatchCount} photos and videos where your face was detected.
                      </>
                    ) : (
                      <>
                        Your purchase is complete. A download link will be sent to your email with all {displayMatchCount} photos and videos.
                      </>
                    )}
                  </p>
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

            <div className="space-y-4">
              <Link href="/find-photos">
                <Button size="lg" className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white">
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
          {/* Back Button */}
          <Link href="/find-photos">
            <Button variant="outline" className="mb-6">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Search Results
            </Button>
          </Link>

          <div className="grid lg:grid-cols-2 gap-8">
            {/* Order Summary */}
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
                {/* Event Details */}
                <div className="bg-gradient-to-r from-purple-100 to-cyan-100 dark:from-purple-900/20 dark:to-cyan-900/20 rounded-lg p-4">
                  <h3 className="font-semibold mb-2">{decodeURIComponent(eventName)}</h3>
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    {matchCount} photos and videos containing your face
                  </p>
                </div>

                {/* Package Contents */}
                <div>
                  <h4 className="font-medium mb-3">What&apos;s Included:</h4>
                  <ul className="space-y-2 text-sm">
                    <li className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-500" />
                      High-resolution photos ({Math.floor(matchCount * 0.8)} files)
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-500" />
                      Videos ({Math.floor(matchCount * 0.2)} files)
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-500" />
                      Organized in ZIP format
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-500" />
                      Instant email delivery
                    </li>
                  </ul>
                </div>

                {/* Pricing */}
                <div className="space-y-3">
                  <Separator />
                  <div className="flex justify-between">
                    <span>Photo Collection</span>
                    <span>${price.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm text-gray-500">
                    <span>Processing Fee</span>
                    <span>${tax.toFixed(2)}</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between font-bold text-lg">
                    <span>Total</span>
                    <span>${total.toFixed(2)}</span>
                  </div>
                </div>

                {/* Security Notice */}
                <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4 flex items-start gap-3">
                  <Shield className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
                  <div className="text-sm">
                    <p className="font-medium text-blue-900 dark:text-blue-100 mb-1">
                      Secure & Private
                    </p>
                    <p className="text-blue-700 dark:text-blue-300">
                      Your photos are processed securely and permanently deleted after 30 days. 
                      Payment processed by Stripe.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Payment Form */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5" />
                  Payment Details
                </CardTitle>
                <CardDescription>
                  Enter your email to continue to secure checkout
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
                    Download link will be sent to this email. You&apos;ll enter payment details on the next page.
                  </p>
                </div>

                <Button 
                  onClick={handlePayment}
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
                      Pay ${total.toFixed(2)} & Download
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