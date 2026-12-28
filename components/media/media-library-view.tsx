"use client";

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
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
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Event, MediaFile } from '@/lib/types';

function renderIndexingBadge(media: MediaFile) {
  if (media.facesDetected > 0) {
    return (
      <Badge variant="secondary" className="bg-black/70 text-white">
        <Users className="w-3 h-3 mr-1" />
        {media.facesDetected}
      </Badge>
    );
  }
  if (media.type !== 'image') return null;

  if (media.indexingStatus === 'pending' || media.indexingStatus === 'processing') {
    return (
      <Badge variant="secondary" className="bg-amber-600/85 text-white border-transparent">
        <Clock className="w-3 h-3 mr-1" />
        Indexing…
      </Badge>
    );
  }
  if (media.indexingStatus === 'failed') {
    return (
      <Badge variant="secondary" className="bg-red-600/85 text-white border-transparent">
        <AlertTriangle className="w-3 h-3 mr-1" />
        Index failed
      </Badge>
    );
  }
  return null;
}

function formatFacesDetailLabel(media: MediaFile): string {
  if (media.type === 'video' || media.indexingStatus === 'skipped') {
    return 'Not applicable';
  }
  if (media.indexingStatus === 'pending' || media.indexingStatus === 'processing') {
    return 'Indexing…';
  }
  if (media.indexingStatus === 'failed') {
    return 'Index failed';
  }
  if (media.indexingStatus === 'indexed') {
    return media.facesDetected === 0 ? '0 (Indexed)' : `${media.facesDetected} detected`;
  }
  return String(media.facesDetected);
}

interface EventOption {
  id: string;
  name: string;
}

export interface MediaLibraryViewProps {
  title: string;
  description: string;
  eventsEndpoint: string;
  filterDescription?: string;
  cardClassName?: string;
  emptyFilterMessage?: string;
  emptyMessage?: string;
  onMediaDeleted?: () => void | Promise<void>;
}

export function MediaLibraryView(props: MediaLibraryViewProps) {
  return (
    <Suspense fallback={null}>
      <MediaLibraryViewInner {...props} />
    </Suspense>
  );
}

function MediaLibraryViewInner({
  title,
  description,
  eventsEndpoint,
  filterDescription = 'Filter by event, type, or search',
  cardClassName,
  emptyFilterMessage = 'No media matches your filters.',
  emptyMessage = 'No media has been uploaded yet.',
  onMediaDeleted,
}: MediaLibraryViewProps) {
  const searchParams = useSearchParams();
  const eventFromUrl = searchParams.get('event') ?? '';

  const [events, setEvents] = useState<EventOption[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [mediaFiles, setMediaFiles] = useState<MediaFile[]>([]);
  const [mediaLoading, setMediaLoading] = useState(true);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEvent, setSelectedEvent] = useState('all');
  const [selectedType, setSelectedType] = useState('all');
  const [selectedMedia, setSelectedMedia] = useState<MediaFile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaFile | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const fetchMedia = useCallback(async (eventIds: string[]) => {
    if (eventIds.length === 0) {
      setMediaFiles([]);
      setMediaLoading(false);
      return;
    }
    setMediaLoading(true);
    setMediaError(null);
    try {
      const res = await fetch(
        `/api/uploads?eventIds=${eventIds.map(encodeURIComponent).join(',')}`
      );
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
        const res = await fetch(eventsEndpoint);
        if (!res.ok) {
          if (res.status === 401) {
            setEventsError('Please sign in to view events.');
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
    void loadEvents();
    return () => {
      cancelled = true;
    };
  }, [eventsEndpoint]);

  useEffect(() => {
    if (events.length === 0) {
      setMediaFiles([]);
      setMediaLoading(false);
      return;
    }
    void fetchMedia(events.map((e) => e.id));
  }, [events, fetchMedia]);

  // Preselect event from ?event= query parameter once events are loaded.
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

  const confirmDeleteMedia = async () => {
    const target = deleteTarget;
    if (!target) return;

    setDeleteTarget(null);
    setDeletingId(target.id);
    try {
      const res = await fetch(`/api/uploads/${encodeURIComponent(target.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to delete media file');
      }
      setMediaFiles((prev) => prev.filter((m) => m.id !== target.id));
      if (selectedMedia?.id === target.id) {
        setSelectedMedia(null);
      }
      toast.success('Media file deleted');
      await onMediaDeleted?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete media file');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownloadMedia = async (media: MediaFile) => {
    if (!media.url) return;
    setDownloadingId(media.id);
    try {
      const res = await fetch(media.url);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = media.filename || 'media';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      // Fallback when cross-origin storage headers block direct blob fetches.
      window.open(media.url, '_blank', 'noopener,noreferrer');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="text-gray-600 dark:text-gray-300">{description}</p>
      </div>

      {(eventsError || mediaError) && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="p-4">
            <p className="text-sm text-destructive">{eventsError || mediaError}</p>
          </CardContent>
        </Card>
      )}

      <Card className={cardClassName}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Filter className="w-5 h-5" />
            Filters
          </CardTitle>
          <CardDescription>{filterDescription}</CardDescription>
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
        <Card className={cardClassName}>
          <CardContent className="p-4 text-center">
            <Images className="w-8 h-8 mx-auto mb-2 text-purple-500" />
            <div className="text-2xl font-bold">{mediaFiles.length}</div>
            <div className="text-sm text-gray-500">Total Files</div>
          </CardContent>
        </Card>
        <Card className={cardClassName}>
          <CardContent className="p-4 text-center">
            <Images className="w-8 h-8 mx-auto mb-2 text-blue-500" />
            <div className="text-2xl font-bold">
              {mediaFiles.filter((m) => m.type === 'image').length}
            </div>
            <div className="text-sm text-gray-500">Images</div>
          </CardContent>
        </Card>
        <Card className={cardClassName}>
          <CardContent className="p-4 text-center">
            <Play className="w-8 h-8 mx-auto mb-2 text-green-500" />
            <div className="text-2xl font-bold">
              {mediaFiles.filter((m) => m.type === 'video').length}
            </div>
            <div className="text-sm text-gray-500">Videos</div>
          </CardContent>
        </Card>
        <Card className={cardClassName}>
          <CardContent className="p-4 text-center">
            <Users className="w-8 h-8 mx-auto mb-2 text-orange-500" />
            <div className="text-2xl font-bold">
              {mediaFiles.reduce((acc, m) => acc + m.facesDetected, 0)}
            </div>
            <div className="text-sm text-gray-500">Faces Detected</div>
          </CardContent>
        </Card>
      </div>

      {eventsLoading || mediaLoading ? (
        <Card className={cardClassName}>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Loader2 className="w-10 h-10 animate-spin text-muted-foreground mb-4" />
            <p className="text-sm text-muted-foreground">Loading media...</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {filteredMedia.map((media) => (
              <Card
                key={media.id}
                className={`group hover:shadow-lg transition-shadow ${cardClassName ?? ''}`}
              >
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
                  {renderIndexingBadge(media) && (
                    <div className="absolute top-2 right-2">{renderIndexingBadge(media)}</div>
                  )}
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors rounded-t-lg flex items-center justify-center opacity-0 group-hover:opacity-100">
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setSelectedMedia(media)}
                        aria-label={`View ${media.filename}`}
                      >
                        <Eye className="w-4 h-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={downloadingId === media.id}
                        onClick={() => void handleDownloadMedia(media)}
                        aria-label={`Download ${media.filename}`}
                      >
                        {downloadingId === media.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={deletingId === media.id}
                        onClick={() => setDeleteTarget(media)}
                        aria-label={`Delete ${media.filename}`}
                      >
                        {deletingId === media.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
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
                    <p className="text-xs text-purple-600 dark:text-purple-400 mt-1">
                      By {media.uploader}
                    </p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {filteredMedia.length === 0 && (
            <Card className={`text-center py-12 ${cardClassName ?? ''}`}>
              <CardContent>
                <Images className="w-12 h-12 mx-auto mb-4 text-gray-400" />
                <h3 className="text-lg font-medium mb-2">No Media Found</h3>
                <p className="text-gray-500 dark:text-gray-400">
                  {searchTerm || selectedEvent !== 'all' || selectedType !== 'all'
                    ? emptyFilterMessage
                    : emptyMessage}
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
                  <p className="font-medium">{formatFacesDetailLabel(selectedMedia)}</p>
                </div>
                <div>
                  <span className="text-gray-500">Uploader:</span>
                  <p className="font-medium">{selectedMedia.uploader || 'Anonymous'}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  disabled={downloadingId === selectedMedia.id}
                  onClick={() => void handleDownloadMedia(selectedMedia)}
                >
                  {downloadingId === selectedMedia.id ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4 mr-2" />
                  )}
                  Download
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  disabled={deletingId === selectedMedia.id}
                  onClick={() => setDeleteTarget(selectedMedia)}
                >
                  {deletingId === selectedMedia.id ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4 mr-2" />
                  )}
                  Delete
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Media File</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `Permanently delete "${deleteTarget.filename}" from ${deleteTarget.eventName || 'this event'}? This removes the file from storage and cannot be undone.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                void confirmDeleteMedia();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete File
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
