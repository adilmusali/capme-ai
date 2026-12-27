"use client";

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Briefcase,
  Camera,
  Calendar,
  ArrowRight,
  Sparkles,
  Upload,
  Mail,
} from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { GuestHeader } from '@/components/guest-header';

export default function OpportunitiesPage() {
  const plannedFeatures = [
    {
      icon: Camera,
      title: 'Verified Photographer Network',
      description:
        'Connect directly with event organizers looking for wedding, corporate, and festival coverage.',
    },
    {
      icon: Calendar,
      title: 'Direct Event Upload Integration',
      description:
        'Upload galleries straight into organizer events with built-in QR sharing and smart upload links.',
    },
    {
      icon: Sparkles,
      title: 'Transparent Payout Rails',
      description:
        'Streamlined gig deposits and photo collection revenue sharing powered by Stripe.',
    },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <GuestHeader right={<ThemeToggle />} />

      <div className="container mx-auto px-4 py-12">
        <div className="max-w-4xl mx-auto space-y-10">
          <div className="text-center space-y-4">
            <Badge variant="secondary" className="inline-flex items-center gap-2">
              <Briefcase className="w-4 h-4" />
              Coming Soon
            </Badge>
            <h1 className="text-3xl md:text-4xl font-bold">
              Photographer &amp; Event Host Marketplace
            </h1>
            <p className="text-lg text-gray-600 dark:text-gray-300 max-w-2xl mx-auto">
              We&apos;re building a dedicated marketplace connecting event organizers with trusted
              photographers and hosts. In the meantime, you can already host events and collect
              guest photos on Capme.ai.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {plannedFeatures.map((feature) => (
              <Card key={feature.title}>
                <CardHeader>
                  <feature.icon className="w-8 h-8 text-purple-500 mb-2" />
                  <CardTitle className="text-lg">{feature.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription>{feature.description}</CardDescription>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="bg-gradient-to-r from-purple-100 to-cyan-100 dark:from-purple-900/20 dark:to-cyan-900/20 border-purple-200 dark:border-purple-800">
            <CardContent className="p-8 text-center space-y-5">
              <h2 className="text-2xl font-bold">Interested in early access?</h2>
              <p className="text-sm text-gray-700 dark:text-gray-300 max-w-xl mx-auto">
                Whether you&apos;re an event photographer or an organizer hosting upcoming events,
                reach out to our team or create an organizer account to get started today.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <Link href="/signup">
                  <Button className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white">
                    Create Organizer Account
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </Link>
                <Link href="/upload-event-photos">
                  <Button variant="outline">
                    <Upload className="w-4 h-4 mr-2" />
                    Upload Event Photos
                  </Button>
                </Link>
                <Link href="/contact">
                  <Button variant="outline">
                    <Mail className="w-4 h-4 mr-2" />
                    Contact Us
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
