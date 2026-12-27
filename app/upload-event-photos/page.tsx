"use client";

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Camera,
  Search,
  Upload,
  CheckCircle,
  Calendar,
  Users,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { ThemeToggle } from '@/components/theme-toggle';
import { useRouter } from 'next/navigation';
import type { Event } from '@/lib/types';
import { GuestHeader } from '@/components/guest-header';
import {
  getGuestUploadBlockedReason,
  guestUploadBlockedDescription,
} from '@/lib/guest-upload-policy-ui';
import { useGuestUploadQueue } from '@/hooks/use-guest-upload-queue';
import { GuestUploadWorkspace } from '@/components/guest-upload-workspace';

export default function UploadEventPhotosPage() {
  const router = useRouter();
  const [events, setEvents] = useState<Event[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [eventId, setEventId] = useState('');
  const [participantName, setParticipantName] = useState('');
  const [participantEmail, setParticipantEmail] = useState('');
  const [eventDescription, setEventDescription] = useState('');
  const [eventFound, setEventFound] = useState<Event | null>(null);
  const [passcode, setPasscode] = useState('');

  const getMeta = useCallback(
    () => ({
      uploaderName: participantName.trim(),
      uploaderEmail: participantEmail.trim(),
      passcode: passcode.trim() || undefined,
    }),
    [participantName, participantEmail, passcode]
  );

  const handleAllCompleted = useCallback(() => {
    toast.success('Photos uploaded successfully! Thank you for participating!');
    router.push(`/upload/${eventId}/thank-you`);
  }, [eventId, router]);

  const {
    uploadedFiles,
    isSubmitting,
    isDragActive,
    policyApiError,
    setPolicyApiError,
    clearPolicyError,
    handleFileSelect,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    removeFile,
    runSequentialUploads,
    hasPendingOrFailed,
    hasFailed,
  } = useGuestUploadQueue({
    eventId,
    getMeta,
    onAllCompleted: handleAllCompleted,
  });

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
    return () => {
      cancelled = true;
    };
  }, []);

  const selectEvent = (e: Event) => {
    setEventId(e.id);
    setEventFound(e);
    setPasscode('');
    clearPolicyError();
    toast.success(`Event selected: ${e.name}`);
  };

  const handleEventIdChange = (value: string) => {
    setEventId(value);
    const found = events.find((ev) => ev.id === value) ?? null;
    setEventFound(found);
    setPasscode('');
    clearPolicyError();
    if (found && value.length === found.id.length) toast.success(`Event found: ${found.name}`);
  };

  const validateRequiredFields = () => {
    if (!eventId || !participantName || !participantEmail) {
      toast.error('Please fill in all required fields');
      return false;
    }

    if (!eventFound) {
      toast.error('Please enter a valid Event ID');
      return false;
    }

    if (eventFound.uploadPasscodeRequired && !passcode.trim()) {
      toast.error('Please enter the event passcode');
      setPolicyApiError({
        code: 'upload_passcode_required',
        message: guestUploadBlockedDescription('upload_passcode_required'),
      });
      return false;
    }

    return true;
  };

  const handleSubmit = async () => {
    if (!validateRequiredFields()) return;

    if (uploadedFiles.length === 0) {
      toast.error('Please upload at least one photo or video');
      return;
    }

    const targets = uploadedFiles.filter(
      (f) => f.status === 'pending' || f.status === 'error'
    );
    if (targets.length === 0) {
      toast.error('No files left to upload');
      return;
    }

    await runSequentialUploads(targets);
  };

  const retryFile = async (id: string) => {
    const fileItem = uploadedFiles.find((f) => f.id === id);
    if (!fileItem || fileItem.status !== 'error') return;
    if (!validateRequiredFields()) return;
    await runSequentialUploads([fileItem]);
  };

  const uploadBlocked = eventFound ? getGuestUploadBlockedReason(eventFound) : null;
  const matchingEvents =
    !eventsLoading && !eventsError && !eventFound && eventId.trim().length > 0
      ? events.filter((e) => {
          const q = eventId.trim().toLowerCase();
          return e.id.toLowerCase().includes(q) || e.name.toLowerCase().includes(q);
        })
      : [];

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <GuestHeader right={<ThemeToggle />} />

      <div className="container mx-auto px-4 py-8">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <Badge variant="secondary" className="mb-4">
              <Camera className="w-4 h-4 mr-2" />
              Event Participant Upload
            </Badge>
            <h1 className="text-3xl md:text-4xl font-bold mb-4">
              Upload Your Event Photos
            </h1>
            <p className="text-xl text-gray-600 dark:text-gray-300 max-w-2xl mx-auto">
              Share your photos from events you&apos;ve participated in. Help others find their memories!
            </p>
          </div>

          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="w-5 h-5" />
                Event Information
              </CardTitle>
              <CardDescription>
                Enter the Event ID to verify and upload your photos
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <Label htmlFor="eventId">Event ID *</Label>
                <div className="relative mt-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="eventId"
                    value={eventId}
                    onChange={(e) => handleEventIdChange(e.target.value)}
                    placeholder="Search by Event ID or name (e.g., evt_001)"
                    className={`pl-10 ${eventFound ? 'border-green-500' : ''}`}
                    autoComplete="off"
                  />
                </div>

                {eventsLoading && (
                  <p className="mt-2 text-sm text-muted-foreground">Loading events…</p>
                )}
                {eventsError && !eventsLoading && (
                  <p className="mt-2 text-sm text-destructive">{eventsError}</p>
                )}

                {!eventsLoading && !eventsError && !eventFound && eventId.trim().length > 0 && (
                  <div className="mt-2 rounded-lg border bg-background">
                    {matchingEvents.slice(0, 6).map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => selectEvent(e)}
                        className="w-full text-left px-3 py-2 hover:bg-muted/50 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">{e.name}</div>
                          <div className="text-xs text-muted-foreground truncate">
                            {e.id} • {e.date}
                          </div>
                        </div>
                        <Badge variant="secondary" className="shrink-0">
                          Select
                        </Badge>
                      </button>
                    ))}
                    {matchingEvents.length === 0 && (
                      <div className="px-3 py-2 text-sm text-muted-foreground">
                        No matching events
                      </div>
                    )}
                  </div>
                )}

                {eventFound && (
                  <div className="mt-3 p-4 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800">
                    <div className="flex items-start gap-3">
                      <CheckCircle className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" />
                      <div>
                        <h4 className="font-medium text-green-800 dark:text-green-200">
                          Event Found: {eventFound.name}
                        </h4>
                        <div className="text-sm text-green-700 dark:text-green-300 mt-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <Calendar className="w-4 h-4" />
                            {eventFound.date}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {eventFound?.uploadPasscodeRequired && !uploadBlocked && (
                  <div className="mt-4">
                    <Label htmlFor="guest-passcode">Event passcode</Label>
                    <Input
                      id="guest-passcode"
                      type="password"
                      autoComplete="off"
                      value={passcode}
                      onChange={(e) => {
                        setPasscode(e.target.value);
                        clearPolicyError();
                      }}
                      placeholder="Code from your organizer"
                      className="mt-1"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Required to upload to this event.
                    </p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="participantName">Your Name *</Label>
                  <Input
                    id="participantName"
                    value={participantName}
                    onChange={(e) => setParticipantName(e.target.value)}
                    placeholder="Enter your full name"
                  />
                </div>
                <div>
                  <Label htmlFor="participantEmail">Your Email *</Label>
                  <Input
                    id="participantEmail"
                    type="email"
                    value={participantEmail}
                    onChange={(e) => setParticipantEmail(e.target.value)}
                    placeholder="your@email.com"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="eventDescription">Event Description (Optional)</Label>
                <Textarea
                  id="eventDescription"
                  value={eventDescription}
                  onChange={(e) => setEventDescription(e.target.value)}
                  placeholder="Share your experience or any details about the photos you're uploading..."
                  rows={3}
                />
              </div>
            </CardContent>
          </Card>

          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="w-5 h-5" />
                Upload Photos & Videos
              </CardTitle>
              <CardDescription>
                Share your photos and videos from the event
              </CardDescription>
            </CardHeader>
            <CardContent>
              <GuestUploadWorkspace
                uploadedFiles={uploadedFiles}
                isSubmitting={isSubmitting}
                isDragActive={isDragActive}
                uploadBlocked={uploadBlocked}
                policyApiError={policyApiError}
                dropzoneTitle="Drag & drop your event photos and videos here"
                onFileSelect={handleFileSelect}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onRetryFile={retryFile}
                onRemoveFile={removeFile}
              />
            </CardContent>
          </Card>

          <div className="flex justify-center">
            <Button
              size="lg"
              onClick={handleSubmit}
              disabled={
                isSubmitting ||
                !eventFound ||
                !!uploadBlocked ||
                !participantName ||
                !participantEmail ||
                uploadedFiles.length === 0 ||
                (eventFound?.uploadPasscodeRequired && !passcode.trim()) ||
                !hasPendingOrFailed
              }
              className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
            >
              {isSubmitting ? (
                <>
                  <Upload className="w-5 h-5 mr-2 animate-spin" />
                  Uploading…
                </>
              ) : hasFailed ? (
                <>
                  <RefreshCw className="w-5 h-5 mr-2" />
                  Retry failed / upload remaining
                </>
              ) : (
                <>
                  <CheckCircle className="w-5 h-5 mr-2" />
                  Share Event Photos
                </>
              )}
            </Button>
          </div>

          <Card className="mt-8 bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800">
            <CardContent className="p-6">
              <div className="flex items-start gap-3">
                <Users className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-medium text-blue-900 dark:text-blue-100 mb-2">
                    Help Others Find Their Memories
                  </h3>
                  <p className="text-sm text-blue-700 dark:text-blue-300">
                    By uploading your photos, you&apos;re helping other event participants find photos of themselves using our AI face recognition technology. Your contribution makes the platform better for everyone!
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
