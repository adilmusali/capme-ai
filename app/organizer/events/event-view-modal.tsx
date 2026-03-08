"use client";

import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { QrCode, Calendar, Camera, Users, Activity, ExternalLink } from 'lucide-react';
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

export function EventViewModal({ events }: { events: Event[] }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const viewId = searchParams.get('view');
  const event = viewId ? events.find((e) => e.id === viewId) : null;

  const close = () => router.replace('/organizer/events');

  const copyUploadLink = () => {
    if (!event) return;
    const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}/upload/${event.id}` : `/upload/${event.id}`;
    navigator.clipboard.writeText(fullUrl);
    toast.success('Upload link copied to clipboard!');
  };

  if (!viewId) return null;
  if (!event) {
    close();
    return null;
  }

  const displayUploadUrl = `/upload/${event.id}`;

  return (
    <Dialog open={true} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div>
            <DialogTitle className="text-2xl">{event.name}</DialogTitle>
            <DialogDescription className="flex items-center gap-1 mt-1">
              <Calendar className="w-4 h-4" />
              {event.date}
            </DialogDescription>
          </div>
          <Badge
            variant="secondary"
            className={`text-white ${getStatusColor(event.status)}`}
          >
            {event.status}
          </Badge>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-4 pt-2">
          <Link
            href={`/organizer/media?event=${event.id}`}
            onClick={close}
            className="bg-muted rounded-lg p-4 text-center hover:ring-2 hover:ring-purple-500/50 transition-all group"
          >
            <Camera className="w-6 h-6 mx-auto mb-2 text-purple-500" />
            <div className="text-xl font-bold">{event.uploads}</div>
            <div className="text-sm text-muted-foreground flex items-center justify-center gap-1">
              Photos
              <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </Link>
          <Link
            href={`/organizer/claims?event=${event.id}`}
            onClick={close}
            className="bg-muted rounded-lg p-4 text-center hover:ring-2 hover:ring-cyan-500/50 transition-all group"
          >
            <Users className="w-6 h-6 mx-auto mb-2 text-cyan-500" />
            <div className="text-xl font-bold">{event.claims}</div>
            <div className="text-sm text-muted-foreground flex items-center justify-center gap-1">
              Claims
              <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </Link>
          <Link
            href={`/organizer/payments?event=${event.id}`}
            onClick={close}
            className="bg-muted rounded-lg p-4 text-center hover:ring-2 hover:ring-green-500/50 transition-all group"
          >
            <Activity className="w-6 h-6 mx-auto mb-2 text-green-500" />
            <div className="text-xl font-bold">${event.revenue}</div>
            <div className="text-sm text-muted-foreground flex items-center justify-center gap-1">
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
            {displayUploadUrl}
          </div>
          <Button variant="secondary" size="sm" onClick={copyUploadLink} className="mt-3">
            Copy upload link
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
