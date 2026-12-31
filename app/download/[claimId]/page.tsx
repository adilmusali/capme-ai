"use client";

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle,
  Clock,
  Download,
  Loader2,
  Package,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { GuestHeader } from '@/components/guest-header';
import { ThemeToggle } from '@/components/theme-toggle';

type DownloadPageState =
  | { kind: 'loading' }
  | { kind: 'building'; eventName: string; fileCount: number }
  | {
      kind: 'ready';
      eventName: string;
      fileCount: number;
      archiveSizeBytes: number | null;
      downloadExpiresAt: string | null;
      directDownloadHref: string;
    }
  | { kind: 'expired'; message: string }
  | { kind: 'revoked'; message: string }
  | { kind: 'error'; message: string };

function formatSize(bytes: number | null): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatExpiry(iso: string | null): string | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export default function ClaimDownloadPage() {
  return (
    <Suspense fallback={null}>
      <ClaimDownloadPageInner />
    </Suspense>
  );
}

function ClaimDownloadPageInner() {
  const params = useParams<{ claimId: string }>();
  const searchParams = useSearchParams();
  const claimId = typeof params?.claimId === 'string' ? params.claimId : '';
  const token = searchParams.get('token')?.trim() ?? '';
  const sessionId = searchParams.get('session_id')?.trim() ?? '';

  const [state, setState] = useState<DownloadPageState>({ kind: 'loading' });

  const buildQuery = useCallback(() => {
    const qs = new URLSearchParams();
    if (token) qs.set('token', token);
    else if (sessionId) qs.set('session_id', sessionId);
    return qs.toString();
  }, [token, sessionId]);

  const checkStatus = useCallback(async () => {
    if (!claimId || (!token && !sessionId)) {
      setState({
        kind: 'error',
        message: 'This download link is incomplete. Please open the full link from your email.',
      });
      return;
    }

    const authQuery = buildQuery();
    const statusUrl = `/api/claims/${encodeURIComponent(claimId)}/download?${authQuery}&format=json`;
    const directDownloadHref = `/api/claims/${encodeURIComponent(claimId)}/download?${authQuery}`;

    try {
      const res = await fetch(statusUrl, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));

      if (res.status === 202 || data.status === 'building') {
        setState({
          kind: 'building',
          eventName: typeof data.eventName === 'string' ? data.eventName : 'Your Event',
          fileCount: typeof data.fileCount === 'number' ? data.fileCount : 0,
        });
        return;
      }

      if (res.status === 410) {
        setState({
          kind: 'expired',
          message:
            typeof data.error === 'string'
              ? data.error
              : 'This download link has expired.',
        });
        return;
      }

      if (res.status === 403) {
        setState({
          kind: 'revoked',
          message:
            typeof data.error === 'string'
              ? data.error
              : 'Download access is not available for this link.',
        });
        return;
      }

      if (!res.ok || data.status !== 'ready') {
        setState({
          kind: 'error',
          message:
            typeof data.error === 'string'
              ? data.error
              : 'We could not load your photo archive. Please try again.',
        });
        return;
      }

      setState({
        kind: 'ready',
        eventName: typeof data.eventName === 'string' ? data.eventName : 'Your Event',
        fileCount: typeof data.fileCount === 'number' ? data.fileCount : 0,
        archiveSizeBytes: typeof data.archiveSizeBytes === 'number' ? data.archiveSizeBytes : null,
        downloadExpiresAt:
          typeof data.downloadExpiresAt === 'string' ? data.downloadExpiresAt : null,
        directDownloadHref,
      });
    } catch {
      setState({
        kind: 'error',
        message: 'Network error while checking your archive. Please try again.',
      });
    }
  }, [claimId, token, sessionId, buildQuery]);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  useEffect(() => {
    if (state.kind !== 'building') return;
    const timer = setInterval(() => {
      void checkStatus();
    }, 2000);
    return () => clearInterval(timer);
  }, [state.kind, checkStatus]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <GuestHeader right={<ThemeToggle />} />
      <div className="container mx-auto px-4 py-16">
        <div className="max-w-xl mx-auto">
          {state.kind === 'loading' && (
            <Card className="text-center py-12">
              <CardContent className="space-y-4">
                <Loader2 className="w-10 h-10 mx-auto animate-spin text-purple-600" />
                <p className="text-sm text-muted-foreground">Verifying your download link…</p>
              </CardContent>
            </Card>
          )}

          {state.kind === 'building' && (
            <Card className="text-center">
              <CardHeader>
                <Loader2 className="w-12 h-12 mx-auto mb-2 animate-spin text-purple-600" />
                <CardTitle>Preparing Your High-Resolution ZIP</CardTitle>
                <CardDescription>
                  Packaging {state.fileCount} {state.fileCount === 1 ? 'file' : 'files'} from{' '}
                  {state.eventName}. This page updates automatically.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button variant="outline" onClick={() => void checkStatus()}>
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Check Now
                </Button>
              </CardContent>
            </Card>
          )}

          {state.kind === 'ready' && (
            <Card className="text-center">
              <CardHeader>
                <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-gradient-to-r from-green-400 to-green-600 flex items-center justify-center">
                  <CheckCircle className="w-9 h-9 text-white" />
                </div>
                <CardTitle className="text-2xl">Your Photos Are Ready</CardTitle>
                <CardDescription>
                  Full-resolution, watermark-free archive from {state.eventName}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="rounded-lg bg-muted/60 p-4">
                    <Package className="w-6 h-6 mx-auto mb-1 text-purple-600" />
                    <div className="text-xl font-bold">{state.fileCount}</div>
                    <div className="text-xs text-muted-foreground">
                      {state.fileCount === 1 ? 'File Included' : 'Files Included'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-muted/60 p-4">
                    <Download className="w-6 h-6 mx-auto mb-1 text-cyan-600" />
                    <div className="text-xl font-bold">
                      {formatSize(state.archiveSizeBytes) ?? 'ZIP'}
                    </div>
                    <div className="text-xs text-muted-foreground">Archive Size</div>
                  </div>
                </div>

                <a href={state.directDownloadHref} className="inline-block w-full">
                  <Button
                    size="lg"
                    className="w-full bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
                  >
                    <Download className="w-5 h-5 mr-2" />
                    Download Full-Resolution ZIP
                  </Button>
                </a>

                {formatExpiry(state.downloadExpiresAt) && (
                  <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Link available until {formatExpiry(state.downloadExpiresAt)}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {state.kind === 'expired' && (
            <Card className="text-center">
              <CardHeader>
                <Clock className="w-12 h-12 mx-auto mb-2 text-amber-500" />
                <CardTitle>Download Link Expired</CardTitle>
                <CardDescription>{state.message}</CardDescription>
              </CardHeader>
              <CardContent>
                <Link href="/find-photos">
                  <Button variant="outline">Back to Find Photos</Button>
                </Link>
              </CardContent>
            </Card>
          )}

          {state.kind === 'revoked' && (
            <Card className="text-center">
              <CardHeader>
                <ShieldAlert className="w-12 h-12 mx-auto mb-2 text-red-500" />
                <CardTitle>Download Access Unavailable</CardTitle>
                <CardDescription>{state.message}</CardDescription>
              </CardHeader>
              <CardContent>
                <Link href="/find-photos">
                  <Button variant="outline">Back to Find Photos</Button>
                </Link>
              </CardContent>
            </Card>
          )}

          {state.kind === 'error' && (
            <Card className="text-center">
              <CardHeader>
                <AlertCircle className="w-12 h-12 mx-auto mb-2 text-destructive" />
                <CardTitle>Could Not Load Archive</CardTitle>
                <CardDescription>{state.message}</CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-center gap-3">
                <Button variant="outline" onClick={() => void checkStatus()}>
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Try Again
                </Button>
                <Link href="/find-photos">
                  <Button variant="ghost">Find Photos</Button>
                </Link>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
