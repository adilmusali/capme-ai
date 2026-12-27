"use client";

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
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
import { Search, Filter, Users, Calendar, ImageIcon, Eye, Loader2 } from 'lucide-react';
import type { Event, MediaFile } from '@/lib/types';

interface IndexedFaceEntry {
  id: string;
  mediaId: string;
  mediaUrl: string;
  mediaFilename: string;
  eventId: string;
  eventName: string;
  facesCount: number;
  createdAt: string;
}

function formatDate(dateString: string) {
  if (!dateString) return '—';
  const dt = new Date(dateString);
  if (Number.isNaN(dt.getTime())) return dateString;
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function AdminFacesPage() {
  const [events, setEvents] = useState<Event[]>([]);
  const [mediaFiles, setMediaFiles] = useState<MediaFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEvent, setSelectedEvent] = useState('all');
  const [selectedFace, setSelectedFace] = useState<IndexedFaceEntry | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const eventsRes = await fetch('/api/admin/events');
        if (!eventsRes.ok) throw new Error('Failed to load events');
        const eventsData: Event[] = await eventsRes.json();
        const eventList = Array.isArray(eventsData) ? eventsData : [];
        if (cancelled) return;
        setEvents(eventList);

        if (eventList.length === 0) {
          setMediaFiles([]);
          return;
        }

        const eventIds = eventList.slice(0, 100).map((e) => e.id);
        const uploadsRes = await fetch(
          `/api/uploads?eventIds=${eventIds.map(encodeURIComponent).join(',')}`
        );
        if (!uploadsRes.ok) throw new Error('Failed to load indexed media');
        const uploadsData: MediaFile[] = await uploadsRes.json();
        if (!cancelled) {
          setMediaFiles(Array.isArray(uploadsData) ? uploadsData : []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load face library');
          setEvents([]);
          setMediaFiles([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const indexedFaces = useMemo<IndexedFaceEntry[]>(() => {
    return mediaFiles
      .filter((media) => media.facesDetected > 0)
      .map((media) => ({
        id: media.id,
        mediaId: media.id,
        mediaUrl: media.url,
        mediaFilename: media.filename,
        eventId: media.eventId,
        eventName: media.eventName,
        facesCount: media.facesDetected,
        createdAt: media.uploadDate,
      }));
  }, [mediaFiles]);

  const filteredFaces = useMemo(
    () =>
      indexedFaces.filter((face) => {
        const matchesSearch =
          face.eventName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          face.mediaFilename.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesEvent = selectedEvent === 'all' || face.eventId === selectedEvent;
        return matchesSearch && matchesEvent;
      }),
    [indexedFaces, searchTerm, selectedEvent]
  );

  const totalFacesCount = useMemo(
    () => indexedFaces.reduce((sum, entry) => sum + entry.facesCount, 0),
    [indexedFaces]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Face Library</h1>
        <p className="text-gray-600 dark:text-gray-300">
          Indexed faces detected across uploaded event media
        </p>
      </div>

      {error && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="p-4">
            <p className="text-sm text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Filter className="w-5 h-5" />
            Filters
          </CardTitle>
          <CardDescription>Filter by event or search by event/media name</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
              <Input
                placeholder="Search by event or media..."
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
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4 text-center">
            <Users className="w-8 h-8 mx-auto mb-2 text-purple-500" />
            <div className="text-2xl font-bold">{totalFacesCount}</div>
            <div className="text-sm text-gray-500">Total Indexed Faces</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <ImageIcon className="w-8 h-8 mx-auto mb-2 text-blue-500" />
            <div className="text-2xl font-bold">{indexedFaces.length}</div>
            <div className="text-sm text-gray-500">Media with Faces</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <Calendar className="w-8 h-8 mx-auto mb-2 text-green-500" />
            <div className="text-2xl font-bold">{events.length}</div>
            <div className="text-sm text-gray-500">Events</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Indexed Media ({filteredFaces.length})</CardTitle>
          <CardDescription>Browse media with detected faces and open source galleries</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
              <p className="text-sm text-muted-foreground">Loading face library…</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                {filteredFaces.map((face) => (
                  <button
                    key={face.id}
                    type="button"
                    onClick={() => setSelectedFace(face)}
                    className="rounded-lg border overflow-hidden hover:ring-2 hover:ring-purple-500/50 transition-all text-left bg-white dark:bg-gray-800/50"
                  >
                    <div className="aspect-square relative bg-gray-100 dark:bg-gray-800">
                      <img
                        src={face.mediaUrl}
                        alt={face.mediaFilename}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                        <Eye className="w-8 h-8 text-white" />
                      </div>
                    </div>
                    <div className="p-2">
                      <p className="text-xs font-medium truncate" title={face.eventName}>
                        {face.eventName}
                      </p>
                      <p className="text-xs text-gray-500 truncate" title={face.mediaFilename}>
                        {face.facesCount} face{face.facesCount === 1 ? '' : 's'} ·{' '}
                        {face.mediaFilename}
                      </p>
                    </div>
                  </button>
                ))}
              </div>

              {filteredFaces.length === 0 && (
                <div className="text-center py-12 text-gray-500 dark:text-gray-400">
                  <Users className="w-12 h-12 mx-auto mb-4 opacity-50" />
                  <p className="font-medium text-foreground mb-1">
                    {searchTerm || selectedEvent !== 'all'
                      ? 'No indexed faces match your filters'
                      : 'No indexed faces yet'}
                  </p>
                  <p className="text-sm">
                    {searchTerm || selectedEvent !== 'all'
                      ? 'Try clearing your search or selecting a different event.'
                      : 'Detected faces will appear here automatically once event photos are indexed.'}
                  </p>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedFace} onOpenChange={() => setSelectedFace(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Indexed Media Details</DialogTitle>
            <DialogDescription>Source media and event for these detected faces</DialogDescription>
          </DialogHeader>
          {selectedFace && (
            <div className="space-y-4">
              <div className="aspect-video rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800">
                <img
                  src={selectedFace.mediaUrl}
                  alt={selectedFace.mediaFilename}
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-gray-400 shrink-0" />
                  <span>
                    <strong>Event:</strong> {selectedFace.eventName}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-gray-400 shrink-0" />
                  <span>
                    <strong>Media:</strong> {selectedFace.mediaFilename}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500">Faces detected:</span> {selectedFace.facesCount}
                </div>
                <div>
                  <span className="text-gray-500">Uploaded:</span>{' '}
                  {formatDate(selectedFace.createdAt)}
                </div>
              </div>
              <Link
                href={`/admin/media?event=${encodeURIComponent(selectedFace.eventId)}`}
                className="inline-block text-sm text-purple-600 dark:text-purple-400 hover:underline"
              >
                View event media →
              </Link>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
