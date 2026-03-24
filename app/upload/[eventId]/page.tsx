"use client";

import { useState, useCallback, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import {
  Camera,
  Upload,
  CheckCircle,
  AlertCircle,
  X,
  Play,
  Image as ImageIcon,
  Home,
  Link2,
  Lock,
} from 'lucide-react';
import { toast } from 'sonner';
import Link from 'next/link';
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

export default function EventUploadPage() {
  const params = useParams();
  const router = useRouter();
  const eventId = (params?.eventId as string) || '';
  
  const [event, setEvent] = useState<Event | null>(null);
  const [eventLoading, setEventLoading] = useState(true);
  const [eventError, setEventError] = useState<string | null>(null);
  const [uploaderName, setUploaderName] = useState('');
  const [uploaderEmail, setUploaderEmail] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [policyApiError, setPolicyApiError] = useState<{
    code: UploadPolicyErrorCode;
    message: string;
  } | null>(null);

  // Track QR scan (fire-and-forget, dedup per session per event)
  useEffect(() => {
    if (!eventId) return;
    const key = `qr_scan_tracked_${eventId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      fetch(`/api/events/${encodeURIComponent(eventId)}/track-scan`, { method: 'POST' })
        .then(() => sessionStorage.setItem(key, '1'))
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
          setPolicyApiError(null);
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
    return () => { cancelled = true; };
  }, [eventId]);

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files) {
      handleFiles(Array.from(files));
    }
  };

  const handleFiles = useCallback((files: File[]) => {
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
  }, []);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragActive(false);
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragActive(false);
    
    const files = Array.from(e.dataTransfer.files);
    handleFiles(files);
  }, [handleFiles]);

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
    if (uploadedFiles.length === 0) {
      toast.error('Please select at least one file to upload');
      return;
    }

    if (event?.uploadPasscodeRequired && !passcode.trim()) {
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
      if (uploaderName.trim()) formData.set('uploaderName', uploaderName.trim());
      if (uploaderEmail.trim()) formData.set('uploaderEmail', uploaderEmail.trim());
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
      toast.success('All files uploaded successfully!');
      router.push(`/upload/${eventId}/thank-you`);
    } catch {
      toast.error('Upload failed. Please try again.');
      setUploadedFiles(prev => prev.map(f => ({ ...f, status: 'error' as const })));
    } finally {
      setIsSubmitting(false);
    }
  };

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
              {policyApiError && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>{guestUploadBlockedTitle(policyApiError.code)}</AlertTitle>
                  <AlertDescription>
                    {guestUploadBlockedDescription(policyApiError.code, policyApiError.message)}
                  </AlertDescription>
                </Alert>
              )}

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
                      setPolicyApiError(null);
                    }}
                    placeholder="Enter the code from your organizer"
                    className="mt-1"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    This event requires a passcode to upload photos.
                  </p>
                </div>
              )}

              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-lg p-12 text-center cursor-pointer transition-colors ${
                  isDragActive 
                    ? 'border-purple-400 bg-purple-50 dark:bg-purple-900/20' 
                    : 'border-gray-300 hover:border-purple-400 hover:bg-gray-50 dark:hover:bg-gray-800'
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
                      Drag & drop photos and videos here
                    </p>
                    <p className="text-gray-500 mb-4">
                      or click to browse your files
                    </p>
                    <Button 
                      type="button"
                      onClick={() => document.getElementById('file-upload')?.click()}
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
                              <Progress 
                                value={file.progress} 
                                className="h-2"
                              />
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

          {uploadedFiles.length > 0 && (
            <div className="flex justify-center">
              <Button 
                size="lg" 
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
              >
                {isSubmitting ? (
                  <>
                    <Upload className="w-5 h-5 mr-2 animate-spin" />
                    Processing Files...
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-5 h-5 mr-2" />
                    Upload All Files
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