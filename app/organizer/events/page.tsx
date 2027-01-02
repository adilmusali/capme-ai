"use client";

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Calendar,
  Plus,
  Search,
  QrCode,
  Camera,
  Users,
  Activity,
  Eye
} from 'lucide-react';
import { useOrganizerModals } from '@/components/organizer-modals-context';
import { toast } from 'sonner';
import type { Event } from '@/lib/types';
import { EventViewModal } from './event-view-modal';
import { getUploadUrl } from '@/lib/upload-links';
import { getGuestUploadLinkStatus } from '@/lib/upload-link-status';

function getStatusColor(status: string) {
  switch (status) {
    case 'active': return 'bg-green-500';
    case 'completed': return 'bg-blue-500';
    case 'draft': return 'bg-gray-500';
    default: return 'bg-gray-500';
  }
}

export default function OrganizerEventsPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const { openCreateEvent } = useOrganizerModals();

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch('/api/organizer/events');
        if (!res.ok) throw new Error('Failed to fetch events');
        const data = await res.json();
        if (!cancelled) setEvents(Array.isArray(data) ? data : []);
      } catch {
        if (!cancelled) setEvents([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const filteredEvents = events.filter((event) =>
    event.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const copyUploadLink = (eventId: string) => {
    const url = getUploadUrl(eventId);
    navigator.clipboard.writeText(url);
    toast.success('Upload link copied to clipboard!');
  };

  return (
    <>
      <Suspense fallback={null}>
        <EventViewModal
          events={events}
          loading={loading}
          onEventUpdated={(updated) =>
            setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
          }
        />
      </Suspense>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">My Events</h1>
            <p className="text-gray-600 dark:text-gray-300">
              View and manage your events and photo collections
            </p>
          </div>
          <Button variant="brand" onClick={openCreateEvent}>
            <Plus className="w-4 h-4 mr-2" />
            Create Event
          </Button>
        </div>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
          <Input
            placeholder="Search events..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>

        {/* Loading */}
        {loading && (
          <div className="text-center py-12 text-gray-500 dark:text-gray-400">
            Loading events…
          </div>
        )}

        {/* Events Grid */}
        {!loading && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredEvents.map((event) => {
            const displayUploadUrl = `/upload/${event.id}`;
            return (
              <Card key={event.id} className="relative group hover:shadow-md transition-shadow">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <CardTitle className="text-lg">{event.name}</CardTitle>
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
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Stats */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-center">
                    <div className="bg-muted/40 border border-border/60 rounded-lg p-2">
                      <Camera className="w-4 h-4 mx-auto mb-1 text-primary" />
                      <div className="text-sm font-medium tabular-nums">{event.uploads}</div>
                      <div className="text-xs text-muted-foreground">Photos</div>
                    </div>
                    <div className="bg-muted/40 border border-border/60 rounded-lg p-2">
                      <Users className="w-4 h-4 mx-auto mb-1 text-cyan-600 dark:text-cyan-400" />
                      <div className="text-sm font-medium tabular-nums">{event.claims}</div>
                      <div className="text-xs text-muted-foreground">Claims</div>
                    </div>
                    <div className="bg-muted/40 border border-border/60 rounded-lg p-2">
                      <Activity className="w-4 h-4 mx-auto mb-1 text-emerald-600 dark:text-emerald-400" />
                      <div className="text-sm font-medium tabular-nums">${event.revenue}</div>
                      <div className="text-xs text-muted-foreground">Revenue</div>
                    </div>
                    <div className="bg-muted/40 border border-border/60 rounded-lg p-2">
                      <QrCode className="w-4 h-4 mx-auto mb-1 text-indigo-600 dark:text-indigo-400" />
                      <div className="text-sm font-medium tabular-nums">{event.qrScans}</div>
                      <div className="text-xs text-muted-foreground">Scans</div>
                    </div>
                  </div>

                  {/* Upload URL */}
                  <div className="bg-muted/50 border border-border/60 rounded-lg p-3">
                    <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <QrCode className="w-4 h-4 text-primary" />
                        <span className="text-sm font-medium">Upload URL</span>
                      </div>
                      <Badge variant="secondary" className="text-[10px] uppercase tracking-wide">
                        {getGuestUploadLinkStatus(event).label}
                      </Badge>
                    </div>
                    <div className="text-xs font-mono bg-background border border-border/60 rounded px-2 py-1 break-all">
                      {displayUploadUrl}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => copyUploadLink(event.id)}
                      className="w-full mt-2 text-xs"
                    >
                      Copy upload link
                    </Button>
                  </div>

                  {/* Actions */}
                  <div className="flex gap-2">
                    <Link href={`/organizer/events?view=${event.id}`} className="flex-1">
                      <Button variant="outline" size="sm" className="w-full">
                        <Eye className="w-4 h-4 mr-1" />
                        View
                      </Button>
                    </Link>
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => copyUploadLink(event.id)}
                    >
                      Copy link
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
        )}

        {/* Empty State */}
        {!loading && filteredEvents.length === 0 && (
          <Card className="text-center py-12">
            <CardContent>
              <Calendar className="w-12 h-12 mx-auto mb-4 text-gray-400" />
              <h3 className="text-lg font-medium mb-2">No Events Found</h3>
              <p className="text-gray-500 mb-4">
                {searchTerm ? 'No events match your search criteria.' : 'Create your first event to get started.'}
              </p>
              {!searchTerm && (
                <Button onClick={openCreateEvent}>
                  <Plus className="w-4 h-4 mr-2" />
                  Create Event
                </Button>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
