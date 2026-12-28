"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
  Search,
  Filter,
  Users,
  Calendar,
  ImageIcon,
  Eye,
  Loader2,
  RefreshCw,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Event, IndexedFaceRecord } from '@/lib/types';

const PAGE_SIZE = 60;

interface AdminFacesSummary {
  totalFaces: number;
  indexedMediaCount: number;
  pendingMediaCount: number;
  failedMediaCount: number;
}

interface AdminFacesApiResponse {
  faces: IndexedFaceRecord[];
  pagination: {
    limit: number;
    offset: number;
    total: number;
    hasMore: boolean;
  };
  summary: AdminFacesSummary;
  providerConfigured: boolean;
  error?: string;
}

const EMPTY_SUMMARY: AdminFacesSummary = {
  totalFaces: 0,
  indexedMediaCount: 0,
  pendingMediaCount: 0,
  failedMediaCount: 0,
};

function formatDate(dateString: string): string {
  if (!dateString) return '—';
  const dt = new Date(dateString);
  if (Number.isNaN(dt.getTime())) return dateString;
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatShortId(id: string): string {
  if (!id) return '—';
  return id.length > 10 ? `${id.slice(0, 8)}…` : id;
}

function formatConfidence(confidence: number): string {
  if (!Number.isFinite(confidence)) return '—';
  return `${confidence.toFixed(1)}%`;
}

function hasValidBoundingBox(face: IndexedFaceRecord): boolean {
  return face.boundingBox.width > 0 && face.boundingBox.height > 0;
}

export default function AdminFacesPage() {
  const [events, setEvents] = useState<Event[]>([]);
  const [faces, setFaces] = useState<IndexedFaceRecord[]>([]);
  const [summary, setSummary] = useState<AdminFacesSummary>(EMPTY_SUMMARY);
  const [pagination, setPagination] = useState({ total: 0, offset: 0, hasMore: false });
  const [providerConfigured, setProviderConfigured] = useState<boolean>(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEvent, setSelectedEvent] = useState('all');
  const [selectedFace, setSelectedFace] = useState<IndexedFaceRecord | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadEvents() {
      try {
        const res = await fetch('/api/admin/events');
        if (!res.ok) return;
        const data: Event[] = await res.json();
        if (!cancelled) {
          setEvents(Array.isArray(data) ? data : []);
        }
      } catch {
        // Event filter list is auxiliary; main face library errors surface below.
      }
    }
    void loadEvents();
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchFacesPage = useCallback(
    async (eventFilter: string, offset: number, append: boolean, signal?: AbortSignal) => {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const params = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String(offset),
        });
        if (eventFilter !== 'all') {
          params.set('eventId', eventFilter);
        }

        const res = await fetch(`/api/admin/faces?${params.toString()}`, { signal });
        const data = (await res.json().catch(() => ({}))) as Partial<AdminFacesApiResponse>;

        if (!res.ok) {
          throw new Error(typeof data.error === 'string' ? data.error : 'Failed to load face library');
        }

        const nextFaces = Array.isArray(data.faces) ? data.faces : [];
        setFaces((prev) => (append ? [...prev, ...nextFaces] : nextFaces));
        setSummary(data.summary ?? EMPTY_SUMMARY);
        setPagination({
          total: data.pagination?.total ?? nextFaces.length,
          offset: (data.pagination?.offset ?? offset) + nextFaces.length,
          hasMore: Boolean(data.pagination?.hasMore),
        });
        if (typeof data.providerConfigured === 'boolean') {
          setProviderConfigured(data.providerConfigured);
        }
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load face library');
        if (!append) {
          setFaces([]);
          setSummary(EMPTY_SUMMARY);
          setPagination({ total: 0, offset: 0, hasMore: false });
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchFacesPage(selectedEvent, 0, false, controller.signal);
    return () => {
      controller.abort();
    };
  }, [selectedEvent, fetchFacesPage]);

  const handleReindex = async () => {
    setReindexing(true);
    try {
      const res = await fetch('/api/admin/faces/reindex', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(selectedEvent !== 'all' ? { eventId: selectedEvent } : {}),
          includeFailed: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        queued?: number;
        dispatched?: boolean;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Failed to start re-indexing');
      }

      if (!data.dispatched || !data.queued) {
        toast.info('No pending or failed image uploads to re-index.');
      } else {
        toast.success(
          `Queued ${data.queued} image${data.queued === 1 ? '' : 's'} for face indexing.`
        );
      }

      await fetchFacesPage(selectedEvent, 0, false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start re-indexing');
    } finally {
      setReindexing(false);
    }
  };

  const filteredFaces = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return faces;
    return faces.filter(
      (face) =>
        face.eventName.toLowerCase().includes(query) ||
        face.mediaFilename.toLowerCase().includes(query) ||
        face.rekognitionFaceId.toLowerCase().includes(query)
    );
  }, [faces, searchTerm]);

  const eligibleReindexCount = summary.pendingMediaCount + summary.failedMediaCount;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Face Library</h1>
          <p className="text-gray-600 dark:text-gray-300">
            AWS Rekognition face detections and background indexing pipeline status
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => void fetchFacesPage(selectedEvent, 0, false)}
            disabled={loading}
            aria-label="Refresh face library"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <Button
            type="button"
            onClick={() => void handleReindex()}
            disabled={reindexing || !providerConfigured || eligibleReindexCount === 0}
          >
            {reindexing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Queueing…
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4 mr-2" />
                Re-index Pending / Failed
                {eligibleReindexCount > 0 ? ` (${eligibleReindexCount})` : ''}
              </>
            )}
          </Button>
        </div>
      </div>

      {!providerConfigured && (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>AWS Rekognition not configured</AlertTitle>
          <AlertDescription>
            Set <code>AWS_REKOGNITION_REGION</code>, <code>AWS_ACCESS_KEY_ID</code>, and{' '}
            <code>AWS_SECRET_ACCESS_KEY</code> on the server to enable automatic face indexing and
            guest selfie matching. New image uploads remain queued as pending until enabled.
          </AlertDescription>
        </Alert>
      )}

      {error && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="p-4 flex items-center justify-between gap-4">
            <p className="text-sm text-destructive">{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void fetchFacesPage(selectedEvent, 0, false)}
            >
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 text-center">
            <Users className="w-7 h-7 mx-auto mb-2 text-purple-500" />
            <div className="text-2xl font-bold">{summary.totalFaces}</div>
            <div className="text-xs sm:text-sm text-muted-foreground">Total Indexed Faces</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <CheckCircle2 className="w-7 h-7 mx-auto mb-2 text-green-500" />
            <div className="text-2xl font-bold">{summary.indexedMediaCount}</div>
            <div className="text-xs sm:text-sm text-muted-foreground">Indexed Media</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <Clock className="w-7 h-7 mx-auto mb-2 text-amber-500" />
            <div className="text-2xl font-bold">{summary.pendingMediaCount}</div>
            <div className="text-xs sm:text-sm text-muted-foreground">Pending / Processing</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <AlertTriangle className="w-7 h-7 mx-auto mb-2 text-red-500" />
            <div className="text-2xl font-bold">{summary.failedMediaCount}</div>
            <div className="text-xs sm:text-sm text-muted-foreground">Failed Uploads</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Filter className="w-5 h-5" />
            Filters
          </CardTitle>
          <CardDescription>
            Filter by event or search by event name, filename, or Rekognition face ID
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
              <Input
                placeholder="Search by event, filename, or face ID…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={selectedEvent} onValueChange={setSelectedEvent}>
              <SelectTrigger className="w-full sm:w-56">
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

      <Card>
        <CardHeader>
          <CardTitle>
            Indexed Faces ({filteredFaces.length}
            {pagination.total > faces.length ? ` of ${pagination.total}` : ''})
          </CardTitle>
          <CardDescription>
            Click any detection to inspect its bounding box, confidence score, and source media
          </CardDescription>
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
                    className="rounded-lg border overflow-hidden hover:ring-2 hover:ring-purple-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 transition-all text-left bg-white dark:bg-gray-800/50"
                  >
                    <div className="aspect-square relative bg-gray-100 dark:bg-gray-800">
                      <img
                        src={face.mediaUrl}
                        alt={`${face.mediaFilename} — face ${formatShortId(face.rekognitionFaceId)}`}
                        className="w-full h-full object-cover"
                      />
                      <Badge
                        variant="secondary"
                        className="absolute top-2 right-2 text-[10px] px-1.5 py-0.5"
                      >
                        {formatConfidence(face.confidence)}
                      </Badge>
                      <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                        <Eye className="w-8 h-8 text-white" />
                      </div>
                    </div>
                    <div className="p-2 space-y-0.5">
                      <p className="text-xs font-medium truncate" title={face.eventName}>
                        {face.eventName || 'Event'}
                      </p>
                      <p
                        className="text-[11px] text-muted-foreground font-mono truncate"
                        title={face.rekognitionFaceId}
                      >
                        {formatShortId(face.rekognitionFaceId)}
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

              {pagination.hasMore && !searchTerm.trim() && (
                <div className="flex justify-center mt-6">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void fetchFacesPage(selectedEvent, pagination.offset, true)}
                    disabled={loadingMore}
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Loading…
                      </>
                    ) : (
                      `Load More (${pagination.total - faces.length} remaining)`
                    )}
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedFace} onOpenChange={() => setSelectedFace(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Indexed Face Details</DialogTitle>
            <DialogDescription>
              Detected bounding box, confidence score, and source media
            </DialogDescription>
          </DialogHeader>
          {selectedFace && (
            <div className="space-y-4">
              <div className="flex items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-900 p-2">
                <div className="relative inline-block max-w-full overflow-hidden rounded-md">
                  <img
                    src={selectedFace.mediaUrl}
                    alt={selectedFace.mediaFilename}
                    className="block max-h-[55vh] w-auto max-w-full"
                  />
                  {hasValidBoundingBox(selectedFace) && (
                    <div
                      aria-label="Detected face bounding box"
                      className="pointer-events-none absolute border-2 border-cyan-400 rounded-sm shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                      style={{
                        left: `${selectedFace.boundingBox.left * 100}%`,
                        top: `${selectedFace.boundingBox.top * 100}%`,
                        width: `${selectedFace.boundingBox.width * 100}%`,
                        height: `${selectedFace.boundingBox.height * 100}%`,
                      }}
                    />
                  )}
                </div>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-gray-400 shrink-0" />
                  <span>
                    <strong>Event:</strong> {selectedFace.eventName || '—'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-gray-400 shrink-0" />
                  <span className="truncate">
                    <strong>Media:</strong> {selectedFace.mediaFilename}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">Confidence:</span>{' '}
                  <strong>{formatConfidence(selectedFace.confidence)}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Face ID:</span>{' '}
                  <code className="text-xs break-all">{selectedFace.rekognitionFaceId}</code>
                </div>
                <div>
                  <span className="text-muted-foreground">Collection:</span>{' '}
                  <code className="text-xs break-all">{selectedFace.rekognitionCollectionId}</code>
                </div>
                <div>
                  <span className="text-muted-foreground">Indexed:</span>{' '}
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
