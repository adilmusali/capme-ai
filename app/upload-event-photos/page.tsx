"use client";

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Camera,
  Search,
  Upload,
  CheckCircle,
  AlertCircle,
  X,
  Play,
  Image as ImageIcon,
  Calendar,
  Users,
  Lock,
} from 'lucide-react';
import { toast } from 'sonner';
import Link from 'next/link';
import { ThemeToggle } from '@/components/theme-toggle';
import { useRouter } from 'next/navigation';
import type { Event } from '@/lib/types';
import { GuestHeader } from '@/components/guest-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  getGuestUploadBlockedReason,
  guestUploadBlockedDescription,
  guestUploadBlockedTitle,
  parseGuestUploadApiError,
} from '@/lib/guest-upload-policy-ui';
import type { UploadPolicyErrorCode } from '@/lib/upload-policy-codes';

interface UploadedFile {
  id: string;
  file: File;
  preview: string;
  status: 'pending' | 'uploading' | 'processing' | 'completed' | 'error';
  progress: number;
}

export default function UploadEventPhotosPage() {
  const router = useRouter();
  const [events, setEvents] = useState<Event[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [eventId, setEventId] = useState('');
  const [participantName, setParticipantName] = useState('');
  const [participantEmail, setParticipantEmail] = useState('');
  const [eventDescription, setEventDescription] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [eventFound, setEventFound] = useState<Event | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [policyApiError, setPolicyApiError] = useState<{
    code: UploadPolicyErrorCode;
    message: string;
  } | null>(null);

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
    setPolicyApiError(null);
    toast.success(`Event selected: ${e.name}`);
  };

  const handleEventIdChange = (value: string) => {
    setEventId(value);
    const found = events.find((ev) => ev.id === value) ?? null;
    setEventFound(found);
    setPasscode('');
    setPolicyApiError(null);
    if (found && value.length === found.id.length) toast.success(`Event found: ${found.name}`);
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files) {
      handleFiles(Array.from(files));
    }
  };

  const handleFiles = (files: File[]) => {
    const validFiles = files.filter(file => {
      const isValidType = file.type.startsWith('image/') || file.type.startsWith('video/');
      const isValidSize = file.size <= 50 * 1024 * 1024; // 50MB
      
      if (!isValidType) {
        toast.error(`${file.name} is not a valid image or video file`);
        return false;
      }
      
      if (!isValidSize) {
        toast.error(`${file.name} is too large. Maximum size is 50MB`);
        return false;
      }
      
      return true;
    });

    const newFiles: UploadedFile[] = validFiles.map(file => ({
      id: `${Date.now()}-${Math.random()}`,
      file,
      preview: URL.createObjectURL(file),
      status: 'pending',
      progress: 0
    }));
    
    setUploadedFiles(prev => [...prev, ...newFiles]);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragActive(false);
    
    const files = Array.from(e.dataTransfer.files);
    handleFiles(files);
  };

  const removeFile = (id: string) => {
    setUploadedFiles(prev => {
      const updated = prev.filter(f => f.id !== id);
      const fileToRemove = prev.find(f => f.id === id);
      if (fileToRemove) {
        URL.revokeObjectURL(fileToRemove.preview);
      }
      return updated;
    });
  };

  const handleSubmit = async () => {
    if (!eventId || !participantName || !participantEmail) {
      toast.error('Please fill in all required fields');
      return;
    }

    if (!eventFound) {
      toast.error('Please enter a valid Event ID');
      return;
    }

    if (uploadedFiles.length === 0) {
      toast.error('Please upload at least one photo or video');
      return;
    }

    if (eventFound.uploadPasscodeRequired && !passcode.trim()) {
      toast.error('Please enter the event passcode');
      setPolicyApiError({
        code: 'upload_passcode_required',
        message: guestUploadBlockedDescription('upload_passcode_required'),
      });
      return;
    }

    setIsSubmitting(true);
    setPolicyApiError(null);
    setUploadedFiles(prev =>
      prev.map(f => ({ ...f, status: 'uploading' as const, progress: 0 }))
    );

    try {
      const formData = new FormData();
      for (const { file } of uploadedFiles) {
        formData.append('files', file);
      }
      formData.set('uploaderName', participantName.trim());
      formData.set('uploaderEmail', participantEmail.trim());
      if (passcode.trim()) formData.set('passcode', passcode.trim());

      const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/uploads`, {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const parsed = parseGuestUploadApiError(data);
        if (parsed) {
          setPolicyApiError({ code: parsed.code, message: parsed.message });
          toast.error(parsed.message);
        } else {
          const message =
            typeof (data as { error?: string })?.error === 'string'
              ? (data as { error: string }).error
              : 'Upload failed. Please try again.';
          toast.error(message);
        }
        setUploadedFiles(prev => prev.map(f => ({ ...f, status: 'error' as const })));
        return;
      }

      setUploadedFiles(prev =>
        prev.map(f => ({ ...f, status: 'completed' as const, progress: 100 }))
      );
      toast.success('Photos uploaded successfully! Thank you for participating!');
      router.push(`/upload/${eventId}/thank-you`);
    } catch {
      toast.error('Upload failed. Please try again.');
      setUploadedFiles(prev => prev.map(f => ({ ...f, status: 'error' as const })));
    } finally {
      setIsSubmitting(false);
    }
  };

  const uploadBlocked = eventFound ? getGuestUploadBlockedReason(eventFound) : null;

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle className="w-5 h-5 text-green-500" />;
      case 'error':
        return <AlertCircle className="w-5 h-5 text-red-500" />;
      default:
        return <Upload className="w-5 h-5 text-blue-500" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed':
        return 'bg-green-500';
      case 'error':
        return 'bg-red-500';
      case 'processing':
        return 'bg-purple-500';
      case 'uploading':
        return 'bg-blue-500';
      default:
        return 'bg-gray-300';
    }
  };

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
              Share your photos from events you've participated in. Help others find their memories!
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
                    {events
                      .filter((e) => {
                        const q = eventId.trim().toLowerCase();
                        return (
                          e.id.toLowerCase().includes(q) ||
                          e.name.toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 6)
                      .map((e) => (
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
                    {events.filter((e) => {
                      const q = eventId.trim().toLowerCase();
                      return e.id.toLowerCase().includes(q) || e.name.toLowerCase().includes(q);
                    }).length === 0 && (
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
                        setPolicyApiError(null);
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
            <CardContent className="space-y-6">
              {policyApiError && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>{guestUploadBlockedTitle(policyApiError.code)}</AlertTitle>
                  <AlertDescription>
                    {guestUploadBlockedDescription(policyApiError.code, policyApiError.message)}
                  </AlertDescription>
                </Alert>
              )}

              {uploadBlocked && eventFound && (
                <Alert>
                  <Lock className="h-4 w-4" />
                  <AlertTitle>{guestUploadBlockedTitle(uploadBlocked)}</AlertTitle>
                  <AlertDescription>
                    {guestUploadBlockedDescription(uploadBlocked)}
                  </AlertDescription>
                </Alert>
              )}

              <div
                onDragOver={uploadBlocked ? undefined : handleDragOver}
                onDragLeave={uploadBlocked ? undefined : handleDragLeave}
                onDrop={uploadBlocked ? (e) => e.preventDefault() : handleDrop}
                className={`border-2 border-dashed rounded-lg p-12 text-center transition-colors ${
                  uploadBlocked
                    ? 'border-muted bg-muted/30 cursor-not-allowed opacity-70'
                    : `cursor-pointer ${
                        isDragActive
                          ? 'border-purple-400 bg-purple-50 dark:bg-purple-900/20'
                          : 'border-gray-300 hover:border-purple-400 hover:bg-gray-50 dark:hover:bg-gray-800'
                      }`
                }`}
              >
                <input
                  type="file"
                  multiple
                  accept="image/*,video/*"
                  onChange={handleFileSelect}
                  className="hidden"
                  id="file-upload"
                />
                <Camera className="w-12 h-12 mx-auto mb-4 text-gray-400" />
                {isDragActive ? (
                  <div>
                    <p className="text-lg font-medium text-purple-600">Drop files here</p>
                    <p className="text-gray-500">Release to upload</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-lg font-medium mb-2">
                      Drag & drop your event photos and videos here
                    </p>
                    <p className="text-gray-500 mb-4">
                      or click to browse your files
                    </p>
                    <Button
                      type="button"
                      disabled={!!uploadBlocked}
                      onClick={() => {
                        if (!uploadBlocked) document.getElementById('file-upload')?.click();
                      }}
                    >
                      <Upload className="w-4 h-4 mr-2" />
                      Choose Files
                    </Button>
                  </div>
                )}
              </div>

              {uploadedFiles.length > 0 && (
                <div className="space-y-4">
                  <h3 className="font-medium flex items-center gap-2">
                    <ImageIcon className="w-4 h-4" />
                    Uploaded Files ({uploadedFiles.length})
                  </h3>
                  
                  <div className="space-y-3">
                    {uploadedFiles.map((file) => (
                      <div key={file.id} className="flex items-center gap-4 p-4 border rounded-lg">
                        <div className="w-16 h-16 rounded-lg overflow-hidden bg-gray-100 flex-shrink-0">
                          {file.file.type.startsWith('image/') ? (
                            <img 
                              src={file.preview} 
                              alt="Preview" 
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Play className="w-6 h-6 text-gray-400" />
                            </div>
                          )}
                        </div>
                        
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">{file.file.name}</p>
                          <p className="text-sm text-gray-500">
                            {(file.file.size / 1024 / 1024).toFixed(1)} MB
                          </p>
                          
                          {file.status !== 'pending' && file.status !== 'completed' && (
                            <div className="mt-2">
                              <Progress value={file.progress} className="h-2" />
                              <p className="text-xs text-gray-500 mt-1">
                                {file.status === 'uploading' ? 'Uploading...' : 
                                 file.status === 'processing' ? 'Processing...' : 
                                 file.status}
                              </p>
                            </div>
                          )}
                        </div>
                        
                        <div className="flex items-center gap-2">
                          {getStatusIcon(file.status)}
                          <Badge 
                            variant="secondary"
                            className={`text-white ${getStatusColor(file.status)}`}
                          >
                            {file.status}
                          </Badge>
                          {file.status === 'pending' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => removeFile(file.id)}
                            >
                              <X className="w-4 h-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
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
                (eventFound?.uploadPasscodeRequired && !passcode.trim())
              }
              className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
            >
              {isSubmitting ? (
                <>
                  <Upload className="w-5 h-5 mr-2 animate-spin" />
                  Uploading Photos...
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
                    By uploading your photos, you're helping other event participants find photos of themselves using our AI face recognition technology. Your contribution makes the platform better for everyone!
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