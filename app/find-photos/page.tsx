"use client";

import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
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
  ChevronRight
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ThemeToggle } from '@/components/theme-toggle';
import { GuestHeader } from '@/components/guest-header';
import type { Event } from '@/lib/types';

interface MatchResult {
  id: string;
  url: string;
  confidence: number;
  isVideo: boolean;
}

export default function FindPhotosPage() {
  const router = useRouter();
  const [events, setEvents] = useState<Event[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [eventSearch, setEventSearch] = useState('');
  const [selectedEvent, setSelectedEvent] = useState('');
  const [eventDropdownOpen, setEventDropdownOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchProgress, setSearchProgress] = useState(0);
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [searchCompleted, setSearchCompleted] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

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
    loadEvents();
    return () => { cancelled = true; };
  }, []);

  const selectedEventData = events.find((e) => e.id === selectedEvent) ?? null;

  const selectEvent = (e: Event) => {
    setEventSearch(e.name);
    setSelectedEvent(e.id);
    setEventDropdownOpen(false);
    toast.success(`Event selected: ${e.name}`);
  };

  const handleEventSearchChange = (value: string) => {
    setEventSearch(value);
    setEventDropdownOpen(true);
    if (selectedEventData && selectedEventData.name !== value) {
      setSelectedEvent('');
    }
  };

  const handleEventInputFocus = () => {
    setEventDropdownOpen(true);
  };

  const handleEventInputBlur = () => {
    // Delay so click on a suggestion registers before we close
    setTimeout(() => setEventDropdownOpen(false), 200);
  };

  const eventMatches = eventSearch.trim().length > 0
    ? events.filter((e) => {
        const q = eventSearch.trim().toLowerCase();
        return e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q);
      }).slice(0, 6)
    : [];

  const showEventDropdown =
    eventDropdownOpen &&
    eventSearch.trim().length > 0 &&
    (!selectedEventData || selectedEventData.name.trim() !== eventSearch.trim());

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        toast.error('Please select an image file');
        return;
      }
      
      if (file.size > 10 * 1024 * 1024) { // 10MB limit
        toast.error('File size must be less than 10MB');
        return;
      }

      setSelectedFile(file);
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      
      // Cleanup old preview URL
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    }
  };

  const simulateSearch = async () => {
    setIsSearching(true);
    setSearchProgress(0);
    setMatches([]);
    setSearchCompleted(false);
    setActiveIndex(null);

    try {
      // Simulate AI processing stages
      const stages = [
        { message: 'Analyzing your selfie...', progress: 20 },
        { message: 'Extracting facial features...', progress: 40 },
        { message: 'Searching event database...', progress: 60 },
        { message: 'Finding matches...', progress: 80 },
        { message: 'Ranking results...', progress: 100 }
      ];

      for (const stage of stages) {
        toast.info(stage.message);
        await new Promise(resolve => setTimeout(resolve, 1000));
        setSearchProgress(stage.progress);
      }

      // Generate mock results
      const mockMatches: MatchResult[] = Array.from({ length: 8 }, (_, i) => ({
        id: `match_${i}`,
        url: `https://images.pexels.com/photos/${2000000 + i * 100000}/pexels-photo-${2000000 + i * 100000}.jpeg?auto=compress&cs=tinysrgb&w=400`,
        confidence: 0.95 - (i * 0.08),
        isVideo: i % 4 === 0
      }));

      setMatches(mockMatches);
      setSearchCompleted(true);
      toast.success(`Found ${mockMatches.length} photos containing your face!`);
    } catch (error) {
      toast.error('Search failed. Please try again.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearch = () => {
    if (!selectedEvent) {
      toast.error('Please select an event');
      return;
    }
    
    if (!selectedFile) {
      toast.error('Please upload a selfie');
      return;
    }

    simulateSearch();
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
    const eventName = events.find(e => e.id === selectedEvent)?.name || 'Unknown Event';
    router.push(`/payment?event=${selectedEvent}&eventName=${encodeURIComponent(eventName)}&matches=${matches.length}`);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <GuestHeader right={<ThemeToggle />} />

      <div className="container mx-auto px-4 py-8 relative">
        {/* Mesh gradient behind Face Search / AI area */}
        <div className="absolute left-1/2 top-1/3 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-blue-500/50 dark:bg-blue-600/45 rounded-full blur-[120px] pointer-events-none z-0" aria-hidden />
        <div className="absolute left-1/2 top-1/3 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-purple-500/40 dark:bg-purple-600/40 rounded-full blur-[100px] pointer-events-none z-0" aria-hidden />
        <div className="max-w-4xl mx-auto relative z-10">
          {/* Page Header */}
          <div className="text-center mb-12">
            <Badge variant="secondary" className="mb-4">
              <Sparkles className="w-4 h-4 mr-2" />
              AI-Powered
            </Badge>
            <h1 className="text-3xl md:text-4xl font-bold mb-4">
              Find Your Photos
            </h1>
            <p className="text-xl text-gray-600 dark:text-gray-300 max-w-2xl mx-auto">
              Upload a selfie and select an event to find all photos containing your face
            </p>
          </div>

          {/* Search Form */}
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
              {/* Event Selection (search) */}
              <div>
                <Label htmlFor="event">Select Event</Label>
                {eventsLoading ? (
                  <div className="flex h-10 w-full items-center rounded-md border border-input bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                    Loading events...
                  </div>
                ) : eventsError ? (
                  <div className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {eventsError}
                  </div>
                ) : events.length === 0 ? (
                  <div className="flex h-10 w-full items-center rounded-md border border-input bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                    No events available yet
                  </div>
                ) : (
                  <div className="relative mt-1">
                    <Search className="absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    <Input
                      id="event"
                      value={eventSearch}
                      onChange={(e) => handleEventSearchChange(e.target.value)}
                      onFocus={handleEventInputFocus}
                      onBlur={handleEventInputBlur}
                      placeholder="Search by event name or ID..."
                      className={`pl-10 ${selectedEvent ? 'border-green-500' : ''}`}
                      autoComplete="off"
                      aria-autocomplete="list"
                      aria-expanded={showEventDropdown}
                    />
                    {showEventDropdown && (
                      <div
                        className="absolute z-20 mt-1 w-full rounded-lg border border-input bg-background shadow-lg"
                        role="listbox"
                      >
                        {eventMatches.length > 0 ? (
                          eventMatches.map((e) => (
                            <button
                              key={e.id}
                              type="button"
                              role="option"
                              aria-selected={selectedEvent === e.id}
                              onMouseDown={(ev) => ev.preventDefault()}
                              onClick={() => selectEvent(e)}
                              className="flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted/70 focus:bg-muted/70 focus:outline-none"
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

              {/* Selfie Upload */}
              <div>
                <Label htmlFor="selfie">Upload Your Selfie</Label>
                <div className="mt-2">
                  <Input
                    id="selfie"
                    type="file"
                    accept="image/*"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  <div className="flex items-center gap-4">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => document.getElementById('selfie')?.click()}
                    >
                      <Upload className="w-4 h-4 mr-2" />
                      Choose Selfie
                    </Button>
                    {selectedFile && (
                      <span className="text-sm text-gray-600">
                        {selectedFile.name}
                      </span>
                    )}
                  </div>
                </div>
                
                {/* Preview */}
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

              {/* Search Button */}
              <Button 
                onClick={handleSearch}
                disabled={isSearching || !selectedEvent || !selectedFile}
                className="w-full bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
                size="lg"
              >
                {isSearching ? (
                  <>
                    <Sparkles className="w-5 h-5 mr-2 animate-spin" />
                    Searching...
                  </>
                ) : (
                  <>
                    <Search className="w-5 h-5 mr-2" />
                    Find My Photos
                  </>
                )}
              </Button>

              {/* Progress */}
              {isSearching && (
                <div className="space-y-2">
                  <Progress value={searchProgress} className="h-2" />
                  <p className="text-sm text-center text-gray-600 dark:text-gray-300">
                    {searchProgress}% complete
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Search Results */}
          {matches.length > 0 && (
            <Card className="relative z-10 bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <CheckCircle className="w-5 h-5 text-green-500" />
                      Found {matches.length} Photos
                    </CardTitle>
                    <CardDescription>
                      Photos where your face was detected with high confidence
                    </CardDescription>
                  </div>
                  {searchCompleted && (
                    <Button 
                      onClick={handlePurchase}
                      className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
                    >
                      <Download className="w-4 h-4 mr-2" />
                      Download All ($3.99)
                      <ArrowRight className="w-4 h-4 ml-2" />
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {/* Results Grid */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 mb-6">
                  {matches.map((match, index) => (
                    <button
                      key={match.id}
                      type="button"
                      className="relative group text-left focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-2 focus:ring-offset-background rounded-lg"
                      onClick={() => setActiveIndex(index)}
                    >
                      <div className="aspect-square rounded-lg overflow-hidden bg-gray-100 relative">
                        <img
                          src={match.url}
                          alt="Matched photo"
                          className="w-full h-full object-cover filter blur-sm group-hover:blur-none transition-all duration-300"
                        />
                        {/* Watermark overlay */}
                        <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-100 group-hover:opacity-0 transition-opacity">
                          <div className="text-white text-xs font-medium bg-black/50 px-2 py-1 rounded">
                            PREVIEW
                          </div>
                        </div>
                        {/* Confidence badge */}
                        <Badge 
                          variant="secondary" 
                          className="absolute top-2 right-2 text-xs"
                        >
                          {(match.confidence * 100).toFixed(0)}%
                        </Badge>
                        {/* Video indicator */}
                        {match.isVideo && (
                          <div className="absolute bottom-2 left-2">
                            <Badge variant="outline" className="text-xs">
                              VIDEO
                            </Badge>
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>

                {/* Info Card */}
                <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
                  <div className="text-sm">
                    <p className="font-medium text-blue-900 dark:text-blue-100 mb-1">
                      Preview Mode
                    </p>
                    <p className="text-blue-700 dark:text-blue-300">
                      Photos are blurred for preview. Purchase to download full-resolution images and videos in a ZIP file.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Lightbox */}
      {activeIndex !== null && matches[activeIndex] && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center"
          onClick={closeLightbox}
        >
          <div
            className="relative w-full h-full flex items-center justify-center px-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close button */}
            <button
              type="button"
              onClick={closeLightbox}
              className="absolute top-4 right-4 text-white/80 hover:text-white rounded-full p-2 bg-black/40"
              aria-label="Close"
            >
              <X className="w-6 h-6" />
            </button>

            {/* Previous */}
            <button
              type="button"
              onClick={showPrevious}
              className="absolute left-4 md:left-8 text-white/80 hover:text-white rounded-full p-2 bg-black/40"
              aria-label="Previous photo"
            >
              <ChevronLeft className="w-7 h-7" />
            </button>

            {/* Next */}
            <button
              type="button"
              onClick={showNext}
              className="absolute right-4 md:right-8 text-white/80 hover:text-white rounded-full p-2 bg-black/40"
              aria-label="Next photo"
            >
              <ChevronRight className="w-7 h-7" />
            </button>

            {/* Image */}
            <div className="max-w-5xl w-full max-h-[80vh] flex flex-col items-center gap-4">
              <div className="w-full h-full flex items-center justify-center">
                <img
                  src={matches[activeIndex].url}
                  alt="Matched photo"
                  className="max-h-[70vh] w-auto rounded-xl shadow-2xl object-contain"
                />
              </div>
              <div className="flex items-center justify-between w-full text-xs md:text-sm text-white/80">
                <span>
                  Photo {activeIndex + 1} of {matches.length}
                </span>
                <div className="flex items-center gap-3">
                  <span>
                    Confidence: {(matches[activeIndex].confidence * 100).toFixed(0)}%
                  </span>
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