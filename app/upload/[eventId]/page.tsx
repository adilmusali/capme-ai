"use client";

import { useState, useCallback, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Camera,
  Upload,
  CheckCircle,
  AlertCircle,
  X,
  Home,
  Link2,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import Link from 'next/link';
import type { Event } from '@/lib/types';
import { GuestHeader } from '@/components/guest-header';
import {
  getGuestUploadBlockedReason,
  guestUploadBlockedDescription,
  guestUploadBlockedTitle,
} from '@/lib/guest-upload-policy-ui';
import { useGuestUploadQueue } from '@/hooks/use-guest-upload-queue';
import { GuestUploadWorkspace } from '@/components/guest-upload-workspace';

export default function EventUploadPage() {
  const params = useParams();
  const router = useRouter();
  const eventId = (params?.eventId as string) || '';

  const [event, setEvent] = useState<Event | null>(null);
  const [eventLoading, setEventLoading] = useState(true);
  const [eventError, setEventError] = useState<string | null>(null);
  const [uploaderName, setUploaderName] = useState('');
  const [uploaderEmail, setUploaderEmail] = useState('');
  const [passcode, setPasscode] = useState('');

  const getMeta = useCallback(
    () => ({
      uploaderName: uploaderName.trim() || undefined,
      uploaderEmail: uploaderEmail.trim() || undefined,
      passcode: passcode.trim() || undefined,
    }),
    [uploaderName, uploaderEmail, passcode]
  );

  const handleAllCompleted = useCallback(() => {
    toast.success('All files uploaded successfully!');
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

  // Track upload QR scan once per browser session for this event.
  useEffect(() => {
    if (!eventId) return;
    const key = `qr_scan_tracked_${eventId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      fetch(`/api/events/${encodeURIComponent(eventId)}/track-scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'upload' }),
      })
        .then((res) => {
          if (res.ok) sessionStorage.setItem(key, '1');
        })
        .catch(() => {});
    } catch {
      // sessionStorage may be unavailable
    }
  }, [eventId]);

  useEffect(() => {
    if (!eventId) {
      setEvent(null);
      setEventError('Invalid event link');
      setEventLoading(false);
      return;
    }
    let cancelled = false;
    async function loadEvent() {
      setEventLoading(true);
      setEventError(null);
      try {
        const res = await fetch(`/api/events/${encodeURIComponent(eventId)}`);
        if (!res.ok) {
          if (res.status === 404) throw new Error('Event not found');
          throw new Error('Failed to load event');
        }
        const data = await res.json();
        if (!cancelled) {
          setEvent(data);
          setEventError(null);
          setPasscode('');
          clearPolicyError();
        }
      } catch (err) {
        if (!cancelled) {
          setEvent(null);
          setEventError(err instanceof Error ? err.message : 'Invalid event link');
        }
      } finally {
        if (!cancelled) setEventLoading(false);
      }
    }
    loadEvent();
    return () => {
      cancelled = true;
    };
  }, [eventId, clearPolicyError]);

  const validatePasscode = () => {
    if (event?.uploadPasscodeRequired && !passcode.trim()) {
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
    if (uploadedFiles.length === 0) {
      toast.error('Please select at least one file to upload');
      return;
    }
    if (!validatePasscode()) return;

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
    if (!validatePasscode()) return;
    await runSequentialUploads([fileItem]);
  };

  if (eventLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Camera className="w-10 h-10 animate-pulse text-purple-500" />
          <p className="text-sm text-gray-500 dark:text-gray-400">Loading event...</p>
        </div>
      </div>
    );
  }

  if (eventError || !event) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900 flex items-center justify-center px-4">
        <Card className="max-w-md w-full">
          <CardHeader>
            <div className="flex items-center gap-2 text-destructive">
              <AlertCircle className="w-6 h-6 flex-shrink-0" />
              <CardTitle>Invalid event link</CardTitle>
            </div>
            <CardDescription>
              This event could not be found or the link is incorrect. Please use a valid QR code or event link from your organizer.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Link href="/upload-event-photos" className="block">
              <Button className="w-full" variant="default">
                <Link2 className="w-4 h-4 mr-2" />
                Enter event ID manually
              </Button>
            </Link>
            <Link href="/" className="block">
              <Button className="w-full" variant="outline">
                <Home className="w-4 h-4 mr-2" />
                Back to homepage
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const uploadBlocked = getGuestUploadBlockedReason(event);
  if (uploadBlocked) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900 flex items-center justify-center px-4">
        <Card className="max-w-md w-full">
          <CardHeader>
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-500">
              <Lock className="w-6 h-6 flex-shrink-0" />
              <CardTitle>{guestUploadBlockedTitle(uploadBlocked)}</CardTitle>
            </div>
            <CardDescription className="text-base text-foreground/80">
              {guestUploadBlockedDescription(uploadBlocked)}
            </CardDescription>
            {event.name && (
              <p className="text-sm text-muted-foreground pt-1">
                Event: <span className="font-medium text-foreground">{event.name}</span>
              </p>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <Link href="/upload-event-photos" className="block">
              <Button className="w-full" variant="outline">
                <Link2 className="w-4 h-4 mr-2" />
                Try another event
              </Button>
            </Link>
            <Link href="/" className="block">
              <Button className="w-full" variant="ghost">
                <Home className="w-4 h-4 mr-2" />
                Back to homepage
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <GuestHeader
        right={
          <Link href="/">
            <Button variant="outline">
              <X className="w-4 h-4 mr-2" />
              Close
            </Button>
          </Link>
        }
      />

      <div className="container mx-auto px-4 py-8">
        <div className="max-w-4xl mx-auto space-y-8">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold">Upload Event Photos</h1>
            <p className="text-gray-600 dark:text-gray-300">
              {event.name}
              {event.date && <span className="ml-2 text-sm">({event.date})</span>}
            </p>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="w-5 h-5" />
                Upload Photos & Videos
              </CardTitle>
              <CardDescription>
                Drag and drop your photos and videos here, or click to browse
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="name">Your Name (Optional)</Label>
                  <Input
                    id="name"
                    value={uploaderName}
                    onChange={(e) => setUploaderName(e.target.value)}
                    placeholder="Enter your name"
                  />
                </div>
                <div>
                  <Label htmlFor="email">Email (Optional)</Label>
                  <Input
                    id="email"
                    type="email"
                    value={uploaderEmail}
                    onChange={(e) => setUploaderEmail(e.target.value)}
                    placeholder="Enter your email"
                  />
                </div>
              </div>

              {event.uploadPasscodeRequired && (
                <div>
                  <Label htmlFor="upload-passcode">Event passcode</Label>
                  <Input
                    id="upload-passcode"
                    type="password"
                    autoComplete="off"
                    value={passcode}
                    onChange={(e) => {
                      setPasscode(e.target.value);
                      clearPolicyError();
                    }}
                    placeholder="Enter the code from your organizer"
                    className="mt-1"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    This event requires a passcode to upload photos.
                  </p>
                </div>
              )}

              <GuestUploadWorkspace
                uploadedFiles={uploadedFiles}
                isSubmitting={isSubmitting}
                isDragActive={isDragActive}
                policyApiError={policyApiError}
                onFileSelect={handleFileSelect}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onRetryFile={retryFile}
                onRemoveFile={removeFile}
              />
            </CardContent>
          </Card>

          {uploadedFiles.length > 0 && (
            <div className="flex justify-center">
              <Button
                size="lg"
                onClick={handleSubmit}
                disabled={isSubmitting || !hasPendingOrFailed}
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
                    Upload all files
                  </>
                )}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
