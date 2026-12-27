"use client";

import { useCallback, useEffect, useState } from 'react';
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
import { QrCode, Calendar, Camera, Users, Activity, ExternalLink, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type { Event } from '@/lib/types';
import { EventUploadPolicySettings } from '@/components/event-upload-policy-settings';
import { getGuestUploadLinkStatus } from '@/lib/upload-link-status';

function getStatusColor(status: string) {
  switch (status) {
    case 'active': return 'bg-green-500';
    case 'completed': return 'bg-blue-500';
    case 'draft': return 'bg-gray-500';
    default: return 'bg-gray-500';
  }
}

export function EventViewModal({
  events,
  loading = false,
  onEventUpdated,
}: {
  events: Event[];
  loading?: boolean;
  onEventUpdated?: (event: Event) => void;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const viewId = searchParams.get('view');
  const event = viewId ? events.find((e) => e.id === viewId) : null;
  const [localEvent, setLocalEvent] = useState<Event | null>(null);

  const close = useCallback(() => {
    router.replace('/organizer/events');
  }, [router]);

  useEffect(() => {
    if (event) setLocalEvent(event);
    else setLocalEvent(null);
  }, [event]);

  // Clear stale ?view= query param only after events finish loading and no match exists.
  useEffect(() => {
    if (!viewId || loading || event) return;
    toast.error('Event not found');
    close();
  }, [viewId, loading, event, close]);

  const displayEvent = localEvent ?? event;

  const copyUploadLink = () => {
    const target = displayEvent ?? event;
    if (!target) return;
    const fullUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/upload/${target.id}`
        : `/upload/${target.id}`;
    navigator.clipboard.writeText(fullUrl);
    toast.success('Upload link copied to clipboard!');
  };

  if (!viewId) return null;

  if (loading && !event) {
    return (
      <Dialog open={true} onOpenChange={(open) => !open && close()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Loading event</DialogTitle>
            <DialogDescription>Fetching event details and upload settings…</DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (!event) {
    return null;
  }

  const ev = displayEvent ?? event;
  const displayUploadUrl = `/upload/${ev.id}`;

  return (
    <Dialog open={true} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div>
            <DialogTitle className="text-2xl">{ev.name}</DialogTitle>
            <DialogDescription className="flex items-center gap-1 mt-1">
              <Calendar className="w-4 h-4" />
              {ev.date}
            </DialogDescription>
          </div>
          <Badge
            variant="secondary"
            className={`text-white ${getStatusColor(ev.status)}`}
          >
            {ev.status}
          </Badge>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-4 pt-2">
          <Link
            href={`/organizer/media?event=${ev.id}`}
            onClick={close}
            className="bg-muted rounded-lg p-4 text-center hover:ring-2 hover:ring-purple-500/50 transition-all group"
          >
            <Camera className="w-6 h-6 mx-auto mb-2 text-purple-500" />
            <div className="text-xl font-bold">{ev.uploads}</div>
            <div className="text-sm text-muted-foreground flex items-center justify-center gap-1">
              Photos
              <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </Link>
          <Link
            href={`/organizer/claims?event=${ev.id}`}
            onClick={close}
            className="bg-muted rounded-lg p-4 text-center hover:ring-2 hover:ring-cyan-500/50 transition-all group"
          >
            <Users className="w-6 h-6 mx-auto mb-2 text-cyan-500" />
            <div className="text-xl font-bold">{ev.claims}</div>
            <div className="text-sm text-muted-foreground flex items-center justify-center gap-1">
              Claims
              <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </Link>
          <Link
            href={`/organizer/payments?event=${ev.id}`}
            onClick={close}
            className="bg-muted rounded-lg p-4 text-center hover:ring-2 hover:ring-green-500/50 transition-all group"
          >
            <Activity className="w-6 h-6 mx-auto mb-2 text-green-500" />
            <div className="text-xl font-bold">${ev.revenue}</div>
            <div className="text-sm text-muted-foreground flex items-center justify-center gap-1">
              Revenue
              <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </Link>
        </div>

        <div className="bg-gradient-to-r from-purple-100 to-cyan-100 dark:from-purple-900/20 dark:to-cyan-900/20 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
            <div className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-purple-600" />
              <span className="font-medium">Upload URL</span>
            </div>
            <Badge variant="outline" className="text-xs">
              {getGuestUploadLinkStatus(ev).label}
            </Badge>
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

        <EventUploadPolicySettings
          event={ev}
          onSaved={(updated) => {
            setLocalEvent(updated);
            onEventUpdated?.(updated);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
