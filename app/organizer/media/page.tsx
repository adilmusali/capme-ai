"use client";

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Images,
  Search,
  Filter,
  Play,
  Eye,
  Download,
  Trash2,
  Users,
  Calendar,
  Loader2,
} from 'lucide-react';
import { OrganizerLayout } from '@/components/organizer-layout';
import { toast } from 'sonner';
import type { MediaFile } from '@/lib/types';
import type { Event } from '@/lib/types';

interface OrganizerEvent {
  id: string;
  name: string;
}

export default function OrganizerMediaPage() {
  return (
    <Suspense fallback={null}>
      <OrganizerMediaPageInner />
    </Suspense>
  );
}

function OrganizerMediaPageInner() {
  const searchParams = useSearchParams();
  const eventFromUrl = searchParams.get('event') ?? '';

  const [events, setEvents] = useState<OrganizerEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [mediaFiles, setMediaFiles] = useState<MediaFile[]>([]);
  const [mediaLoading, setMediaLoading] = useState(true);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEvent, setSelectedEvent] = useState('all');
  const [selectedType, setSelectedType] = useState('all');
  const [selectedMedia, setSelectedMedia] = useState<MediaFile | null>(null);

  const fetchMedia = useCallback(async (eventIds: string[]) => {
    if (eventIds.length === 0) {
      setMediaFiles([]);
      setMediaLoading(false);
      return;
    }
    setMediaLoading(true);
    setMediaError(null);
    try {
      const res = await fetch(`/api/uploads?eventIds=${eventIds.map(encodeURIComponent).join(',')}`);
      if (!res.ok) {
        if (res.status === 401) {
          setMediaError('Please sign in to view media.');
          setMediaFiles([]);
          return;
        }
        const data = await res.json().catch(() => ({}));
        throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to load media');
      }
      const data = await res.json();
      setMediaFiles(Array.isArray(data) ? data : []);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Failed to load media');
      setMediaFiles([]);
      toast.error('Failed to load media');
    } finally {
      setMediaLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadEvents() {
      setEventsLoading(true);
      setEventsError(null);
      try {
        const res = await fetch('/api/organizer/events');
        if (!res.ok) {
          if (res.status === 401) {
            setEventsError('Please sign in to view your events.');
            setEvents([]);
            return;
          }
          throw new Error('Failed to load events');
        }
        const data = await res.json();
        if (!cancelled) {
          const list = Array.isArray(data) ? data : [];
          setEvents(list.map((e: Event) => ({ id: e.id, name: e.name })));
        }
      } catch (err) {
        if (!cancelled) {
          setEventsError(err instanceof Error ? err.message : 'Failed to load events');
          setEvents([]);
          toast.error('Failed to load events');
        }
      } finally {
        if (!cancelled) setEventsLoading(false);
      }
    }
    loadEvents();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (events.length === 0) {
      setMediaFiles([]);
      setMediaLoading(false);
      return;
    }
    const eventIds = events.map((e) => e.id);
    fetchMedia(eventIds);
  }, [events, fetchMedia]);

  // Preselect event from ?event= query once events are loaded
  useEffect(() => {
    if (!eventsLoading && eventFromUrl && events.some((e) => e.id === eventFromUrl)) {
      setSelectedEvent(eventFromUrl);
    }
  }, [eventsLoading, eventFromUrl, events]);

  const filteredMedia = mediaFiles.filter((media) => {
    const matchesSearch =
      media.filename.toLowerCase().includes(searchTerm.toLowerCase()) ||
      media.eventName.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesEvent = selectedEvent === 'all' || media.eventId === selectedEvent;
    const matchesType = selectedType === 'all' || media.type === selectedType;
    return matchesSearch && matchesEvent && matchesType;
  });

  const handleDeleteMedia = (id: string) => {
    setMediaFiles((prev) => prev.filter((m) => m.id !== id));
    setSelectedMedia(null);
    toast.success('Media file removed');
  };

  const handleViewMedia = (media: MediaFile) => {
    setSelectedMedia(media);
  };

  return (
    <OrganizerLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Media Library</h1>
          <p className="text-gray-600 dark:text-gray-300">
            View and manage photos and videos from your events
          </p>
        </div>

        {(eventsError || mediaError) && (
          <Card className="border-destructive/50 bg-destructive/5">
            <CardContent className="p-4">
              <p className="text-sm text-destructive">{eventsError || mediaError}</p>
            </CardContent>
          </Card>
        )}

        <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Filter className="w-5 h-5" />
              Filters
            </CardTitle>
            <CardDescription>
              Filter by event, type, or search
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                <Input
                  placeholder="Search media..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={selectedEvent} onValueChange={setSelectedEvent}>
                <SelectTrigger className="w-full sm:w-48">
                  <SelectValue placeholder="Select event" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Events</SelectItem>
                  {events.map((event) => (
                    <SelectItem key={event.id} value={event.id}>
                      {event.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={selectedType} onValueChange={setSelectedType}>
                <SelectTrigger className="w-full sm:w-32">
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="image">Images</SelectItem>
                  <SelectItem value="video">Videos</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15">
            <CardContent className="p-4 text-center">
              <Images className="w-8 h-8 mx-auto mb-2 text-purple-500" />
              <div className="text-2xl font-bold">{mediaFiles.length}</div>
              <div className="text-sm text-gray-500">Total Files</div>
            </CardContent>
          </Card>
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15">
            <CardContent className="p-4 text-center">
              <Images className="w-8 h-8 mx-auto mb-2 text-blue-500" />
              <div className="text-2xl font-bold">{mediaFiles.filter((m) => m.type === 'image').length}</div>
              <div className="text-sm text-gray-500">Images</div>
            </CardContent>
          </Card>
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15">
            <CardContent className="p-4 text-center">
              <Play className="w-8 h-8 mx-auto mb-2 text-green-500" />
              <div className="text-2xl font-bold">{mediaFiles.filter((m) => m.type === 'video').length}</div>
              <div className="text-sm text-gray-500">Videos</div>
            </CardContent>
          </Card>
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15">
            <CardContent className="p-4 text-center">
              <Users className="w-8 h-8 mx-auto mb-2 text-orange-500" />
              <div className="text-2xl font-bold">{mediaFiles.reduce((acc, m) => acc + m.facesDetected, 0)}</div>
              <div className="text-sm text-gray-500">Faces Detected</div>
            </CardContent>
          </Card>
        </div>

        {(eventsLoading || mediaLoading) ? (
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <Loader2 className="w-10 h-10 animate-spin text-muted-foreground mb-4" />
              <p className="text-sm text-muted-foreground">Loading media...</p>
            </CardContent>
          </Card>
        ) : (
        <>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {filteredMedia.map((media) => (
            <Card key={media.id} className="group hover:shadow-lg transition-shadow bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15">
              <div className="relative aspect-square">
                <img
                  src={media.url}
                  alt={media.filename}
                  className="w-full h-full object-cover rounded-t-lg"
                />
                {media.type === 'video' && (
                  <div className="absolute top-2 left-2">
                    <Badge variant="secondary" className="bg-black/70 text-white">
                      <Play className="w-3 h-3 mr-1" />
                      Video
                    </Badge>
                  </div>
                )}
                {media.facesDetected > 0 && (
                  <div className="absolute top-2 right-2">
                    <Badge variant="secondary" className="bg-black/70 text-white">
                      <Users className="w-3 h-3 mr-1" />
                      {media.facesDetected}
                    </Badge>
                  </div>
                )}
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors rounded-t-lg flex items-center justify-center opacity-0 group-hover:opacity-100">
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => handleViewMedia(media)}>
                      <Eye className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="secondary">
                      <Download className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => handleDeleteMedia(media.id)}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
              <CardContent className="p-3">
                <h4 className="font-medium text-sm truncate">{media.filename}</h4>
                <p className="text-xs text-gray-500 truncate">{media.eventName}</p>
                <div className="flex items-center justify-between mt-2">
                  <span className="text-xs text-gray-500">{media.size}</span>
                  <div className="flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-gray-400" />
                    <span className="text-xs text-gray-500">{media.uploadDate}</span>
                  </div>
                </div>
                {media.uploader && (
                  <p className="text-xs text-purple-600 dark:text-purple-400 mt-1">By {media.uploader}</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>

        {filteredMedia.length === 0 && (
          <Card className="text-center py-12 bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15">
            <CardContent>
              <Images className="w-12 h-12 mx-auto mb-4 text-gray-400" />
              <h3 className="text-lg font-medium mb-2">No Media Found</h3>
              <p className="text-gray-500 dark:text-gray-400">
                {searchTerm || selectedEvent !== 'all' || selectedType !== 'all'
                  ? 'No media matches your filters.'
                  : 'No media has been uploaded yet.'}
              </p>
            </CardContent>
          </Card>
        )}
        </>
        )}

        <Dialog open={!!selectedMedia} onOpenChange={() => setSelectedMedia(null)}>
          <DialogContent className="max-w-4xl">
            <DialogHeader>
              <DialogTitle>{selectedMedia?.filename}</DialogTitle>
              <DialogDescription>
                From {selectedMedia?.eventName} • {selectedMedia?.uploadDate}
              </DialogDescription>
            </DialogHeader>
            {selectedMedia && (
              <div className="space-y-4">
                <div className="aspect-video bg-gray-100 dark:bg-gray-800 rounded-lg overflow-hidden">
                  {selectedMedia.type === 'video' ? (
                    <video
                      src={selectedMedia.url}
                      controls
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <img
                      src={selectedMedia.url}
                      alt={selectedMedia.filename}
                      className="w-full h-full object-contain"
                    />
                  )}
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <span className="text-gray-500">Type:</span>
                    <p className="font-medium capitalize">{selectedMedia.type}</p>
                  </div>
                  <div>
                    <span className="text-gray-500">Size:</span>
                    <p className="font-medium">{selectedMedia.size}</p>
                  </div>
                  <div>
                    <span className="text-gray-500">Faces:</span>
                    <p className="font-medium">{selectedMedia.facesDetected}</p>
                  </div>
                  <div>
                    <span className="text-gray-500">Uploader:</span>
                    <p className="font-medium">{selectedMedia.uploader || 'Anonymous'}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1">
                    <Download className="w-4 h-4 mr-2" />
                    Download
                  </Button>
                  <Button variant="outline" className="flex-1">
                    <Users className="w-4 h-4 mr-2" />
                    View Faces
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1"
                    onClick={() => {
                      handleDeleteMedia(selectedMedia.id);
                    }}
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    Delete
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </OrganizerLayout>
  );
}
