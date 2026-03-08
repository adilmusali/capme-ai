"use client";

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Calendar,
  ArrowLeft,
  QrCode,
  Camera,
  Users,
  Activity,
  ExternalLink,
} from 'lucide-react';
import { OrganizerLayout } from '@/components/organizer-layout';
import { toast } from 'sonner';
import type { Event } from '@/lib/types';

function getStatusColor(status: string) {
  switch (status) {
    case 'active': return 'bg-green-500';
    case 'completed': return 'bg-blue-500';
    case 'draft': return 'bg-gray-500';
    default: return 'bg-gray-500';
  }
}

export function EventDetailClient({ event, uploadUrl }: { event: Event; uploadUrl: string }) {
  const copyUploadLink = () => {
    const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${uploadUrl.startsWith('/') ? '' : '/'}${uploadUrl}` : uploadUrl;
    navigator.clipboard.writeText(fullUrl);
    toast.success('Upload link copied to clipboard!');
  };

  return (
    <OrganizerLayout>
      <div className="space-y-6 max-w-2xl">
        <Link
          href="/organizer/events"
          className="inline-flex items-center text-sm text-gray-600 dark:text-gray-300 hover:text-purple-600 dark:hover:text-purple-400"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to events
        </Link>

        <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="text-2xl">{event.name}</CardTitle>
              <CardDescription className="flex items-center gap-1 mt-1">
                <Calendar className="w-4 h-4" />
                {event.date}
              </CardDescription>
            </div>
            <Badge
              variant="secondary"
              className={`text-white ${getStatusColor(event.status)}`}
            >
              {event.status}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-3 gap-4">
              <Link
                href={`/organizer/media?event=${event.id}`}
                className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 rounded-lg p-4 text-center shadow-lg shadow-black/5 dark:shadow-black/20 hover:ring-2 hover:ring-purple-500/50 transition-all group"
              >
                <Camera className="w-6 h-6 mx-auto mb-2 text-purple-500" />
                <div className="text-xl font-bold">{event.uploads}</div>
                <div className="text-sm text-gray-500 flex items-center justify-center gap-1">
                  Photos
                  <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </Link>
              <Link
                href={`/organizer/claims?event=${event.id}`}
                className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 rounded-lg p-4 text-center shadow-lg shadow-black/5 dark:shadow-black/20 hover:ring-2 hover:ring-cyan-500/50 transition-all group"
              >
                <Users className="w-6 h-6 mx-auto mb-2 text-cyan-500" />
                <div className="text-xl font-bold">{event.claims}</div>
                <div className="text-sm text-gray-500 flex items-center justify-center gap-1">
                  Claims
                  <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </Link>
              <Link
                href={`/organizer/payments?event=${event.id}`}
                className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 rounded-lg p-4 text-center shadow-lg shadow-black/5 dark:shadow-black/20 hover:ring-2 hover:ring-green-500/50 transition-all group"
              >
                <Activity className="w-6 h-6 mx-auto mb-2 text-green-500" />
                <div className="text-xl font-bold">${event.revenue}</div>
                <div className="text-sm text-gray-500 flex items-center justify-center gap-1">
                  Revenue
                  <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </Link>
            </div>

            <div className="bg-gradient-to-r from-purple-100 to-cyan-100 dark:from-purple-900/20 dark:to-cyan-900/20 rounded-lg p-4">
              <div className="flex items-center gap-2 mb-2">
                <QrCode className="w-5 h-5 text-purple-600" />
                <span className="font-medium">Upload URL</span>
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                Share this link or use it in a QR code so guests can upload photos to this event.
              </p>
              <div className="text-sm font-mono bg-white dark:bg-gray-800 rounded px-3 py-2 break-all">
                {uploadUrl}
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={copyUploadLink}
                className="mt-3"
              >
                Copy upload link
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </OrganizerLayout>
  );
}
