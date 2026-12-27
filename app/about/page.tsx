import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Camera, Shield, Sparkles, Users } from 'lucide-react';
import { GuestHeader } from '@/components/guest-header';
import { ThemeToggle } from '@/components/theme-toggle';

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <GuestHeader right={<ThemeToggle />} />

      <div className="container mx-auto px-4 py-8">
        <div className="max-w-4xl mx-auto space-y-8">
          <Link href="/">
            <Button variant="outline">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Home
            </Button>
          </Link>

          <div className="text-center space-y-3">
            <div className="w-16 h-16 mx-auto rounded-full bg-gradient-to-r from-purple-500 to-cyan-500 flex items-center justify-center">
              <Camera className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-3xl md:text-4xl font-bold">About Capme.ai</h1>
            <p className="text-lg text-gray-600 dark:text-gray-300 max-w-2xl mx-auto">
              Helping event organizers, photographers, and guests turn scattered event albums into
              instant, personal memories.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card>
              <CardHeader>
                <Sparkles className="w-8 h-8 text-purple-500 mb-2" />
                <CardTitle className="text-lg">Effortless Discovery</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-gray-600 dark:text-gray-300">
                Guests should never have to scroll through thousands of event photos just to find
                moments with friends and family.
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <Users className="w-8 h-8 text-cyan-500 mb-2" />
                <CardTitle className="text-lg">Built for Organizers</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-gray-600 dark:text-gray-300">
                Smart QR upload links, passcodes, upload limits, and clear analytics make collecting
                and sharing media simple for any event size.
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <Shield className="w-8 h-8 text-green-500 mb-2" />
                <CardTitle className="text-lg">Privacy First</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-gray-600 dark:text-gray-300">
                We protect guest uploads with strict access controls and secure Stripe-powered
                checkout flows.
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h2 className="font-semibold text-lg">Ready to host your next event?</h2>
                <p className="text-sm text-muted-foreground">
                  Create an organizer account or contact our team with questions.
                </p>
              </div>
              <div className="flex gap-2">
                <Link href="/signup">
                  <Button>Get Started</Button>
                </Link>
                <Link href="/contact">
                  <Button variant="outline">Contact Us</Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
