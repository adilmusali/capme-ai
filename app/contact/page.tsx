import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Mail, MessageSquare, HelpCircle } from 'lucide-react';
import { GuestHeader } from '@/components/guest-header';
import { ThemeToggle } from '@/components/theme-toggle';

export default function ContactPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <GuestHeader right={<ThemeToggle />} />

      <div className="container mx-auto px-4 py-8">
        <div className="max-w-3xl mx-auto space-y-8">
          <Link href="/">
            <Button variant="outline">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Home
            </Button>
          </Link>

          <div className="text-center space-y-3">
            <div className="w-16 h-16 mx-auto rounded-full bg-gradient-to-r from-purple-500 to-cyan-500 flex items-center justify-center">
              <Mail className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-3xl md:text-4xl font-bold">Contact Us</h1>
            <p className="text-lg text-gray-600 dark:text-gray-300">
              Questions about hosting an event, partnerships, or your photo order? Reach our team
              directly.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Mail className="w-5 h-5 text-purple-500" />
                  General &amp; Organizer Inquiries
                </CardTitle>
                <CardDescription>Events, custom pricing, and partnerships</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="text-muted-foreground">
                  Email us with your event date, expected guest count, and any questions.
                </p>
                <a
                  href="mailto:hello@capme.ai"
                  className="inline-block font-medium text-purple-600 dark:text-purple-400 hover:underline"
                >
                  hello@capme.ai
                </a>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <MessageSquare className="w-5 h-5 text-cyan-500" />
                  Order &amp; Technical Support
                </CardTitle>
                <CardDescription>Help with uploads, claims, or Stripe receipts</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="text-muted-foreground">
                  Include your event name or Stripe session ID so we can resolve your request
                  quickly.
                </p>
                <a
                  href="mailto:support@capme.ai"
                  className="inline-block font-medium text-purple-600 dark:text-purple-400 hover:underline"
                >
                  support@capme.ai
                </a>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <HelpCircle className="w-6 h-6 text-purple-500 shrink-0" />
                <div>
                  <h2 className="font-semibold">Looking for quick answers?</h2>
                  <p className="text-sm text-muted-foreground">
                    Browse common questions about uploads, QR codes, and downloads.
                  </p>
                </div>
              </div>
              <Link href="/support">
                <Button variant="outline">Visit Support</Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
