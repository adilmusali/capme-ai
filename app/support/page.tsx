import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, HelpCircle, Mail } from 'lucide-react';
import { GuestHeader } from '@/components/guest-header';
import { ThemeToggle } from '@/components/theme-toggle';

const FAQS = [
  {
    question: 'How do I upload photos to an event?',
    answer:
      'Scan the event QR code provided by your organizer or visit the Upload Event Photos page, select the event, enter the passcode if required, and drop your photos or videos.',
  },
  {
    question: 'How do I find photos of myself?',
    answer:
      'Open the Find Photos page (or scan the event Find My Photos QR code), select your event, and upload a clear front-facing selfie.',
  },
  {
    question: 'How do downloads and refunds work?',
    answer:
      'Payments are processed securely by Stripe. Once payment is confirmed, you can download your ZIP archive directly from the confirmation page. Contact support if you need help with an order.',
  },
  {
    question: 'Why does an upload link say it is closed or expired?',
    answer:
      'Organizers can set an upload deadline, a maximum file cap, or toggle guest uploads off after an event ends. Contact your event organizer if you need the link reopened.',
  },
];

export default function SupportPage() {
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
              <HelpCircle className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-3xl md:text-4xl font-bold">Support &amp; FAQ</h1>
            <p className="text-lg text-gray-600 dark:text-gray-300">
              Answers to common questions for event guests and organizers
            </p>
          </div>

          <div className="space-y-4">
            {FAQS.map((faq) => (
              <Card key={faq.question}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-lg">{faq.question}</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-gray-600 dark:text-gray-300">
                  {faq.answer}
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardContent className="p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h2 className="font-semibold">Still need assistance?</h2>
                <p className="text-sm text-muted-foreground">
                  Our support team responds to order and organizer inquiries by email.
                </p>
              </div>
              <Link href="/contact">
                <Button>
                  <Mail className="w-4 h-4 mr-2" />
                  Contact Support
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
