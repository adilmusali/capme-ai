"use client";

import { useParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { GuestHeader } from '@/components/guest-header';
import { ThemeToggle } from '@/components/theme-toggle';
import {
  CheckCircle,
  Camera,
  Upload,
  ArrowRight,
  Home,
  Search,
} from 'lucide-react';
import Link from 'next/link';

export default function ThankYouPage() {
  const params = useParams();
  const eventId = (params?.eventId as string) || '';

  return (
    <div className="min-h-screen bg-background">
      <GuestHeader right={<ThemeToggle />} />
      <div className="container mx-auto px-4 py-14">
        <div className="max-w-2xl mx-auto text-center">
          <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CheckCircle className="w-9 h-9" />
          </div>

          <Card variant="elevated" className="mb-8">
            <CardHeader>
              <Badge variant="secondary" className="mx-auto mb-4 w-fit">
                <Upload className="w-4 h-4 mr-2" />
                Upload Complete
              </Badge>
              <CardTitle className="text-3xl md:text-4xl font-bold mb-3">
                Thank You!
              </CardTitle>
              <p className="text-lg text-muted-foreground">
                Your media has been successfully uploaded and processed with AI
              </p>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="bg-muted/50 border border-border/60 rounded-lg p-6">
                <h3 className="font-semibold mb-2 flex items-center gap-2">
                  <Camera className="w-5 h-5 text-primary" />
                  What happens next?
                </h3>
                <ul className="text-sm text-muted-foreground space-y-2 text-left">
                  <li>• Your photos are being processed with AI face detection</li>
                  <li>• Faces are extracted and stored securely for matching</li>
                  <li>• Anyone can now find photos containing their face</li>
                  <li>• All data is automatically deleted after 30 days</li>
                </ul>
              </div>

              <div className="text-center">
                <p className="text-sm text-muted-foreground">
                  Event ID:{' '}
                  <span className="font-mono bg-muted px-2 py-1 rounded text-foreground">
                    {eventId}
                  </span>
                </p>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link href={`/upload/${eventId}`}>
                <Button size="lg" variant="outline">
                  <Upload className="w-5 h-5 mr-2" />
                  Upload More Files
                </Button>
              </Link>
              <Link href="/find-photos">
                <Button size="lg" variant="brand">
                  <Search className="w-5 h-5 mr-2" />
                  Find My Photos
                  <ArrowRight className="w-5 h-5 ml-2" />
                </Button>
              </Link>
            </div>

            <Link href="/">
              <Button variant="ghost" className="text-muted-foreground">
                <Home className="w-4 h-4 mr-2" />
                Back to Homepage
              </Button>
            </Link>
          </div>

          <Card variant="subtle" className="mt-12">
            <CardContent className="p-6">
              <h3 className="font-semibold mb-2">Share with Friends</h3>
              <p className="text-sm text-muted-foreground mb-4">
                Tell others about this event so they can upload their photos too!
              </p>
              <div className="bg-background border border-border/60 rounded-lg p-3 text-sm font-mono break-all">
                {typeof window !== 'undefined' && `${window.location.origin}/upload/${eventId}`}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}