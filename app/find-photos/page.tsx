"use client";

import { Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Search,
  Upload,
  Sparkles,
  ArrowRight,
  AlertCircle,
  CheckCircle,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
  Info,
  Loader2,
  Film,
  ImageIcon,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { ThemeToggle } from '@/components/theme-toggle';
import { GuestHeader } from '@/components/guest-header';
import type { Event } from '@/lib/types';
import { COLLECTION_PRICE_CENTS, formatCents } from '@/lib/pricing';

interface MatchResult {
  id: string;
  url: string;
  confidence: number;
  isVideo: boolean;
  previewAvailable?: boolean;
}

const ALLOWED_SELFIE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

interface SearchApiResponse {
  status: 'ok' | 'no_matches' | 'no_face_detected' | 'provider_unconfigured';
  claimId: string | null;
  matches: MatchResult[];
  photoCount: number;
  videoCount: number;
  message?: string;
  error?: string;
}

export default function FindPhotosPage() {
  return (
    <Suspense fallback={null}>
      <FindPhotosPageInner />
    </Suspense>
  );
}

function FindPhotosPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const eventFromUrl = searchParams.get('event') ?? '';

  const [events, setEvents] = useState<Event[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [eventSearch, setEventSearch] = useState('');
  const [selectedEvent, setSelectedEvent] = useState('');
  const [eventDropdownOpen, setEventDropdownOpen] = useState(false);
  const [highlightedOption, setHighlightedOption] = useState(-1);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [isSearching, setIsSearching] = useState(false);
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [claimId, setClaimId] = useState<string | null>(null);
  const [photoCount, setPhotoCount] = useState(0);
  const [videoCount, setVideoCount] = useState(0);
  const [searchNotice, setSearchNotice] = useState<{
    title: string;
    description: string;
  } | null>(null);
  const [searchCompleted, setSearchCompleted] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const previewUrlRef = useRef(previewUrl);
  previewUrlRef.current = previewUrl;
  const selfieInputRef = useRef<HTMLInputElement | null>(null);
  const trackedFindScanRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadEvents() {
      setEventsLoading(true);
      setEventsError(null);
      try {
        const res = await fetch('/api/events');
        if (!res.ok) throw new Error('Failed to load events');
        const data = await res.json();
        if (!cancelled) setEvents(Array.isArray(data) ? data : []);
      } catch (err) {
        if (!cancelled) {
          setEventsError(err instanceof Error ? err.message : 'Failed to load events');
          setEvents([]);
        }
      } finally {
        if (!cancelled) setEventsLoading(false);
      }
    }
    void loadEvents();
    return () => {
      cancelled = true;
    };
  }, []);

  // Preselect event and record a find-photos QR scan once per browser session when arriving via ?event=...
  useEffect(() => {
    if (eventsLoading || !eventFromUrl) return;
    const match = events.find((e) => e.id === eventFromUrl);
    if (!match) return;

    if (!selectedEvent) {
      setSelectedEvent(match.id);
      setEventSearch(match.name);
      setEventDropdownOpen(false);
    }

    if (trackedFindScanRef.current === match.id) return;
    const storageKey = `qr_scan_tracked_find_${match.id}`;
    try {
      if (sessionStorage.getItem(storageKey)) {
        trackedFindScanRef.current = match.id;
        return;
      }
      trackedFindScanRef.current = match.id;
      fetch(`/api/events/${encodeURIComponent(match.id)}/track-scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'find_photos' }),
      })
        .then((res) => {
          if (res.ok) {
            sessionStorage.setItem(storageKey, '1');
          } else if (trackedFindScanRef.current === match.id) {
            trackedFindScanRef.current = null;
          }
        })
        .catch(() => {
          if (trackedFindScanRef.current === match.id) {
            trackedFindScanRef.current = null;
          }
        });
    } catch {
      // sessionStorage may be unavailable in restricted browsing modes
    }
  }, [eventsLoading, eventFromUrl, events, selectedEvent]);

  const selectedEventData = events.find((e) => e.id === selectedEvent) ?? null;

  const selectEvent = (e: Event) => {
    setEventSearch(e.name);
    setSelectedEvent(e.id);
    setEventDropdownOpen(false);
    setHighlightedOption(-1);
    setSearchNotice(null);
    toast.success(`Event selected: ${e.name}`);
  };

  const handleEventSearchChange = (value: string) => {
    setEventSearch(value);
    setEventDropdownOpen(true);
    setHighlightedOption(-1);
    if (selectedEventData && selectedEventData.name !== value) {
      setSelectedEvent('');
    }
  };

  const handleEventInputFocus = () => {
    setEventDropdownOpen(true);
  };

  const handleEventInputBlur = () => {
    setTimeout(() => setEventDropdownOpen(false), 200);
  };

  const eventMatches =
    eventSearch.trim().length > 0
      ? events
          .filter((e) => {
            const q = eventSearch.trim().toLowerCase();
            return e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q);
          })
          .slice(0, 6)
      : [];

  const showEventDropdown =
    eventDropdownOpen &&
    eventSearch.trim().length > 0 &&
    (!selectedEventData || selectedEventData.name.trim() !== eventSearch.trim());

  const handleEventKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showEventDropdown || eventMatches.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedOption((prev) => (prev + 1) % eventMatches.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedOption((prev) => (prev <= 0 ? eventMatches.length - 1 : prev - 1));
    } else if (event.key === 'Enter' && highlightedOption >= 0) {
      event.preventDefault();
      selectEvent(eventMatches[highlightedOption]);
    } else if (event.key === 'Escape') {
      setEventDropdownOpen(false);
    }
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_SELFIE_MIME_TYPES.has(file.type)) {
      toast.error('Please select a JPEG, PNG, WebP, or GIF image');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast.error('File size must be less than 10MB');
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setSearchNotice(null);
  };

  const handleSearch = async () => {
    if (!selectedEvent) {
      toast.error('Please select an event');
      return;
    }

    if (!selectedFile) {
      toast.error('Please upload a selfie');
      return;
    }

    setIsSearching(true);
    setMatches([]);
    setClaimId(null);
    setPhotoCount(0);
    setVideoCount(0);
    setSearchNotice(null);
    setSearchCompleted(false);
    setActiveIndex(null);

    try {
      const formData = new FormData();
      formData.append('eventId', selectedEvent);
      formData.append('selfie', selectedFile);

      const res = await fetch('/api/find-photos/search', {
        method: 'POST',
        body: formData,
      });
      const data: SearchApiResponse = await res.json().catch(() => ({
        status: 'no_matches',
        claimId: null,
        matches: [],
        photoCount: 0,
        videoCount: 0,
        error: 'Search failed. Please try again.',
      }));

      if (!res.ok) {
        throw new Error(data.error || 'Search failed. Please try again.');
      }

      if (data.status === 'provider_unconfigured') {
        setSearchNotice({
          title: 'Face indexing not yet active',
          description:
            data.message ||
            'AI face indexing is not yet enabled for this event. Check back soon or contact your event organizer.',
        });
        return;
      }

      if (data.status === 'no_face_detected') {
        setSearchNotice({
          title: 'No face detected in your selfie',
          description:
            data.message ||
            'We could not detect a clear face in your selfie. Please upload a well-lit, front-facing photo.',
        });
        return;
      }

      if (data.status === 'no_matches' || data.matches.length === 0) {
        setSearchNotice({
          title: 'No matching photos found',
          description:
            data.message ||
            'We did not find photos matching your selfie in this event yet. Try a clearer front-facing photo or check back later.',
        });
        return;
      }

      setMatches(data.matches);
      setClaimId(data.claimId);
      setPhotoCount(data.photoCount);
      setVideoCount(data.videoCount);
      setSearchCompleted(true);
      toast.success(`Found ${data.matches.length} photos containing your face!`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Search failed. Please try again.');
    } finally {
      setIsSearching(false);
    }
  };

  const closeLightbox = useCallback(() => {
    setActiveIndex(null);
  }, []);

  const showNext = useCallback(() => {
    if (!matches.length) return;
    setActiveIndex((prev) => {
      if (prev === null) return prev;
      return (prev + 1) % matches.length;
    });
  }, [matches.length]);

  const showPrevious = useCallback(() => {
    if (!matches.length) return;
    setActiveIndex((prev) => {
      if (prev === null) return prev;
      return (prev - 1 + matches.length) % matches.length;
    });
  }, [matches.length]);

  useEffect(() => {
    if (activeIndex === null) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeLightbox();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        showNext();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        showPrevious();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeIndex, closeLightbox, showNext, showPrevious]);

  const handlePurchase = () => {
    const eventName = events.find((e) => e.id === selectedEvent)?.name || 'Event';
    const params = new URLSearchParams({
      event: selectedEvent,
      eventName,
      matches: String(matches.length),
      photos: String(photoCount),
      videos: String(videoCount),
    });
    if (claimId) {
      params.set('claimId', claimId);
    }
    router.push(`/payment?${params.toString()}`);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <GuestHeader right={<ThemeToggle />} />

      <div className="container mx-auto px-4 py-8 relative">
        <div
          className="absolute left-1/2 top-1/3 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-blue-500/50 dark:bg-blue-600/45 rounded-full blur-[120px] pointer-events-none z-0"
          aria-hidden
        />
        <div
          className="absolute left-1/2 top-1/3 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-purple-500/40 dark:bg-purple-600/40 rounded-full blur-[100px] pointer-events-none z-0"
          aria-hidden
        />
        <div className="max-w-4xl mx-auto relative z-10">
          <div className="text-center mb-12">
            <Badge variant="secondary" className="mb-4">
              <Sparkles className="w-4 h-4 mr-2" />
              AI-Powered
            </Badge>
            <h1 className="text-3xl md:text-4xl font-bold mb-4">Find Your Photos</h1>
            <p className="text-xl text-gray-600 dark:text-gray-300 max-w-2xl mx-auto">
              Upload a selfie and select an event to find all photos containing your face
            </p>
          </div>

          <Card className="mb-8 bg-white/60 dark:bg-zinc-900/60 backdrop-blur-xl border-white/10 border-width-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Search className="w-5 h-5" />
                Photo Search
              </CardTitle>
              <CardDescription>
                Choose an event and upload a clear selfie to find your photos
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <Label htmlFor="event">Select Event</Label>
                {eventsLoading ? (
                  <div className="flex h-10 w-full items-center rounded-md border border-input bg-muted/50 px-3 py-2 text-sm text-muted-foreground mt-1">
                    Loading events...
                  </div>
                ) : eventsError ? (
                  <div className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive mt-1">
                    {eventsError}
                  </div>
                ) : events.length === 0 ? (
                  <div className="flex h-10 w-full items-center rounded-md border border-input bg-muted/50 px-3 py-2 text-sm text-muted-foreground mt-1">
                    No events available yet
                  </div>
                ) : (
                  <div className="relative mt-1">
                    <Search className="absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    <Input
                      id="event"
                      role="combobox"
                      aria-autocomplete="list"
                      aria-expanded={showEventDropdown}
                      aria-controls="event-search-listbox"
                      value={eventSearch}
                      onChange={(e) => handleEventSearchChange(e.target.value)}
                      onFocus={handleEventInputFocus}
                      onBlur={handleEventInputBlur}
                      onKeyDown={handleEventKeyDown}
                      placeholder="Search by event name or ID..."
                      className={`pl-10 ${selectedEvent ? 'border-green-500' : ''}`}
                      autoComplete="off"
                    />
                    {showEventDropdown && (
                      <div
                        id="event-search-listbox"
                        className="absolute z-20 mt-1 w-full rounded-lg border border-input bg-background shadow-lg"
                        role="listbox"
                      >
                        {eventMatches.length > 0 ? (
                          eventMatches.map((e, index) => (
                            <button
                              key={e.id}
                              type="button"
                              role="option"
                              aria-selected={selectedEvent === e.id || highlightedOption === index}
                              onMouseDown={(ev) => ev.preventDefault()}
                              onClick={() => selectEvent(e)}
                              className={`flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted/70 focus:bg-muted/70 focus:outline-none ${
                                highlightedOption === index ? 'bg-muted/70' : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-medium truncate">{e.name}</div>
                                <div className="truncate text-sm text-muted-foreground">
                                  {e.id} · {e.date}
                                </div>
                              </div>
                              <Badge variant="secondary" className="shrink-0">
                                Select
                              </Badge>
                            </button>
                          ))
                        ) : (
                          <div className="px-3 py-2.5 text-sm text-muted-foreground">
                            No matching events
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div>
                <Label htmlFor="selfie">Upload Your Selfie</Label>
                <div className="mt-2">
                  <Input
                    ref={selfieInputRef}
                    id="selfie"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  <div className="flex items-center gap-4">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => selfieInputRef.current?.click()}
                    >
                      <Upload className="w-4 h-4 mr-2" />
                      Choose Selfie
                    </Button>
                    {selectedFile && (
                      <span className="text-sm text-gray-600 dark:text-gray-300 truncate">
                        {selectedFile.name}
                      </span>
                    )}
                  </div>
                </div>

                {previewUrl && (
                  <div className="mt-4">
                    <div className="w-32 h-32 rounded-lg overflow-hidden border-2 border-purple-200 dark:border-purple-800">
                      <img
                        src={previewUrl}
                        alt="Selfie preview"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                )}
              </div>

              <Button
                onClick={() => void handleSearch()}
                disabled={isSearching || !selectedEvent || !selectedFile}
                className="w-full bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
                size="lg"
              >
                {isSearching ? (
                  <>
                    <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                    Searching event photos…
                  </>
                ) : (
                  <>
                    <Search className="w-5 h-5 mr-2" />
                    Find My Photos
                  </>
                )}
              </Button>

              {searchNotice && (
                <Alert>
                  <Info className="h-4 w-4" />
                  <AlertTitle>{searchNotice.title}</AlertTitle>
                  <AlertDescription>{searchNotice.description}</AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>

          {matches.length > 0 && (
            <Card className="relative z-10 bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <CheckCircle className="w-5 h-5 text-green-500" />
                      Found {matches.length} Matches
                    </CardTitle>
                    <CardDescription>
                      Photos and videos where your face was detected with high confidence
                    </CardDescription>
                  </div>
                  {searchCompleted && (
                    <Button
                      onClick={handlePurchase}
                      className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
                    >
                      <Download className="w-4 h-4 mr-2" />
                      Download All ({formatCents(COLLECTION_PRICE_CENTS)})
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 mb-6">
                  {matches.map((match, index) => (
                    <button
                      key={match.id}
                      type="button"
                      className="relative group text-left focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-2 focus:ring-offset-background rounded-lg"
                      onClick={() => setActiveIndex(index)}
                    >
                      <div className="aspect-square rounded-lg overflow-hidden bg-gray-100 dark:bg-zinc-900 relative">
                        {match.url && match.previewAvailable !== false ? (
                          <img
                            src={match.url}
                            alt="Watermarked matched photo preview"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-3 text-center text-muted-foreground">
                            {match.isVideo ? (
                              <>
                                <Film className="w-8 h-8 opacity-70" />
                                <span className="text-xs font-medium">
                                  Video included in ZIP
                                </span>
                              </>
                            ) : (
                              <>
                                <ImageIcon className="w-8 h-8 opacity-70" />
                                <span className="text-xs font-medium">
                                  Preview preparing…
                                </span>
                              </>
                            )}
                          </div>
                        )}
                        <Badge variant="secondary" className="absolute top-2 right-2 text-xs">
                          {(match.confidence * 100).toFixed(0)}%
                        </Badge>
                        {match.isVideo ? (
                          <div className="absolute bottom-2 left-2">
                            <Badge variant="outline" className="text-xs bg-black/60 text-white border-white/20">
                              VIDEO
                            </Badge>
                          </div>
                        ) : (
                          <div className="absolute bottom-2 left-2">
                            <Badge variant="outline" className="text-[10px] bg-black/55 text-white border-white/20">
                              PREVIEW
                            </Badge>
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
                  <div className="text-sm">
                    <p className="font-medium text-blue-900 dark:text-blue-100 mb-1">
                      Watermarked Preview
                    </p>
                    <p className="text-blue-700 dark:text-blue-300">
                      Low-resolution watermarked previews are shown for verification. Complete
                      checkout to download full-resolution, watermark-free originals in a ZIP file.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {activeIndex !== null && matches[activeIndex] && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center"
          onClick={closeLightbox}
        >
          <div
            className="relative w-full h-full flex items-center justify-center px-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={closeLightbox}
              className="absolute top-4 right-4 text-white/80 hover:text-white rounded-full p-2 bg-black/40"
              aria-label="Close"
            >
              <X className="w-6 h-6" />
            </button>

            <button
              type="button"
              onClick={showPrevious}
              className="absolute left-4 md:left-8 text-white/80 hover:text-white rounded-full p-2 bg-black/40"
              aria-label="Previous photo"
            >
              <ChevronLeft className="w-7 h-7" />
            </button>

            <button
              type="button"
              onClick={showNext}
              className="absolute right-4 md:right-8 text-white/80 hover:text-white rounded-full p-2 bg-black/40"
              aria-label="Next photo"
            >
              <ChevronRight className="w-7 h-7" />
            </button>

            <div className="max-w-5xl w-full max-h-[80vh] flex flex-col items-center gap-4">
              <div className="w-full h-full flex items-center justify-center">
                {matches[activeIndex].url && matches[activeIndex].previewAvailable !== false ? (
                  <img
                    src={matches[activeIndex].url}
                    alt="Watermarked matched photo preview"
                    className="max-h-[70vh] w-auto rounded-xl shadow-2xl object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center gap-3 rounded-xl bg-white/10 px-10 py-14 text-white/80">
                    {matches[activeIndex].isVideo ? (
                      <>
                        <Film className="w-12 h-12" />
                        <p className="text-sm">
                          Full-resolution video will be included in your purchased ZIP archive.
                        </p>
                      </>
                    ) : (
                      <>
                        <ImageIcon className="w-12 h-12" />
                        <p className="text-sm">Preview is still being prepared.</p>
                      </>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between w-full text-xs md:text-sm text-white/80">
                <span>
                  Photo {activeIndex + 1} of {matches.length}
                </span>
                <div className="flex items-center gap-3">
                  <span>Confidence: {(matches[activeIndex].confidence * 100).toFixed(0)}%</span>
                  {matches[activeIndex].isVideo && (
                    <span className="uppercase tracking-wide">Video</span>
                  )}
                  <span className="hidden md:inline">
                    Use ← → keys to navigate, Esc to close
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
