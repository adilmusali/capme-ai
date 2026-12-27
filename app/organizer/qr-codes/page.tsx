"use client";

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { QrCode, Plus, Download, Copy, Calendar, Search, Upload } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useOrganizerModals } from '@/components/organizer-modals-context';
import { toast } from 'sonner';
import type { Event } from '@/lib/types';
import { getFindPhotosUrl, getUploadUrl } from '@/lib/upload-links';
import { downloadQrSvgAsPng } from '@/lib/qr-download';

type QrMode = 'upload' | 'find';

export default function OrganizerQrCodesPage() {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [qrMode, setQrMode] = useState<QrMode>('upload');
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const { openGenerateQR, openCreateEvent } = useOrganizerModals();

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch('/api/organizer/events');
        if (!res.ok) throw new Error('Failed to fetch events');
        const data = await res.json();
        if (!cancelled) setEvents(Array.isArray(data) ? data : []);
      } catch {
        if (!cancelled) setEvents([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const getEventQrUrl = (eventId: string) =>
    qrMode === 'upload' ? getUploadUrl(eventId) : getFindPhotosUrl(eventId);

  const getRelativePathLabel = (eventId: string) =>
    qrMode === 'upload' ? `/upload/${eventId}` : `/find-photos?event=${eventId}`;

  const copyUrl = (url: string) => {
    navigator.clipboard.writeText(url);
    toast.success(
      qrMode === 'upload'
        ? 'Upload link copied to clipboard'
        : 'Photo search link copied to clipboard'
    );
  };

  return (
    <>
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
          <div>
            <h1 className="text-3xl font-bold">QR Codes</h1>
            <p className="text-gray-600 dark:text-gray-300">
              Generate and download QR codes for guest photo uploads or selfie search
            </p>
          </div>
          <Button
            className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
            onClick={openGenerateQR}
          >
            <Plus className="w-4 h-4 mr-2" />
            Generate QR Code
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">QR Mode:</span>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={qrMode === 'upload' ? 'default' : 'outline'}
              onClick={() => setQrMode('upload')}
            >
              <Upload className="w-4 h-4 mr-1.5" />
              Guest Photo Upload
            </Button>
            <Button
              type="button"
              size="sm"
              variant={qrMode === 'find' ? 'default' : 'outline'}
              onClick={() => setQrMode('find')}
            >
              <Search className="w-4 h-4 mr-1.5" />
              Find My Photos
            </Button>
          </div>
        </div>

        {loading && (
          <div className="text-center py-12 text-gray-500 dark:text-gray-400">
            Loading events…
          </div>
        )}

        {!loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {events.map((event) => {
              const targetUrl = getEventQrUrl(event.id);
              return (
                <Card
                  key={event.id}
                  className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20"
                >
                  <CardHeader className="pb-2">
                    <CardTitle className="text-lg">{event.name}</CardTitle>
                    <CardDescription className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-4 h-4" />
                        {event.date}
                      </span>
                      <span className="text-xs text-gray-500">{event.qrScans} scans</span>
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex justify-center rounded-lg bg-white p-4 border border-gray-200 dark:border-gray-700">
                      <QRCodeSVG
                        id={`qr-${qrMode}-${event.id}`}
                        value={targetUrl}
                        size={160}
                        level="M"
                        includeMargin={false}
                      />
                    </div>
                    <p className="text-xs font-mono text-gray-500 break-all">
                      {getRelativePathLabel(event.id)}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => setSelectedEvent(event)}
                      >
                        <QrCode className="w-4 h-4 mr-1" />
                        View
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => copyUrl(targetUrl)}
                        aria-label={`Copy ${qrMode} link for ${event.name}`}
                      >
                        <Copy className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          downloadQrSvgAsPng(
                            `qr-${qrMode}-${event.id}`,
                            `qr-${qrMode}-${event.name.replace(/\s+/g, '-')}.png`
                          )
                        }
                        aria-label={`Download ${qrMode} QR code for ${event.name}`}
                      >
                        <Download className="w-4 h-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {!loading && events.length === 0 && (
          <Card className="text-center py-12">
            <CardContent>
              <QrCode className="w-12 h-12 mx-auto mb-4 text-gray-400" />
              <h3 className="text-lg font-medium mb-2">No events yet</h3>
              <p className="text-gray-500 mb-4">
                Create an event first, then generate QR codes for photo uploads or selfie search.
              </p>
              <Button onClick={openCreateEvent}>Create event</Button>
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={!!selectedEvent} onOpenChange={() => setSelectedEvent(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{selectedEvent?.name}</DialogTitle>
            <DialogDescription>
              {qrMode === 'upload'
                ? 'Scan to open the photo upload page for this event'
                : 'Scan to open AI photo search preselected to this event'}
            </DialogDescription>
          </DialogHeader>
          {selectedEvent && (
            <div className="space-y-4">
              <div className="flex justify-center rounded-lg bg-white p-6 border border-gray-200 dark:border-gray-700">
                <QRCodeSVG
                  id={`qr-modal-${qrMode}-${selectedEvent.id}`}
                  value={getEventQrUrl(selectedEvent.id)}
                  size={240}
                  level="M"
                />
              </div>
              <p className="text-sm font-mono text-gray-500 break-all text-center">
                {getEventQrUrl(selectedEvent.id)}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => copyUrl(getEventQrUrl(selectedEvent.id))}
                >
                  <Copy className="w-4 h-4 mr-2" />
                  Copy link
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    downloadQrSvgAsPng(
                      `qr-modal-${qrMode}-${selectedEvent.id}`,
                      `qr-${qrMode}-${selectedEvent.name.replace(/\s+/g, '-')}.png`
                    );
                    setSelectedEvent(null);
                  }}
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
