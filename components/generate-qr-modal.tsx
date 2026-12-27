"use client";

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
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
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { QRCodeSVG } from 'qrcode.react';
import { Copy, Download, Loader2, Plus, Search, Upload } from 'lucide-react';
import { useOrganizerModals } from '@/components/organizer-modals-context';
import { useOrganizerShell } from '@/components/organizer-layout';
import { toast } from 'sonner';
import { getFindPhotosUrl, getUploadUrl } from '@/lib/upload-links';
import { downloadQrSvgAsPng } from '@/lib/qr-download';

type QrMode = 'upload' | 'find';

export function GenerateQRModal() {
  const { generateQROpen, closeGenerateQR, openCreateEvent } = useOrganizerModals();
  const { events, eventsLoading, refreshOrganizerShell } = useOrganizerShell();
  const [selectedId, setSelectedId] = useState<string>('');
  const [qrMode, setQrMode] = useState<QrMode>('upload');

  useEffect(() => {
    if (!generateQROpen) return;
    void refreshOrganizerShell();
  }, [generateQROpen, refreshOrganizerShell]);

  useEffect(() => {
    if (events.length === 0) {
      setSelectedId('');
      return;
    }
    setSelectedId((prev) =>
      prev && events.some((event) => event.id === prev) ? prev : events[0].id
    );
  }, [events]);

  const selectedEvent = events.find((e) => e.id === selectedId) ?? null;
  const targetUrl = selectedEvent
    ? qrMode === 'upload'
      ? getUploadUrl(selectedEvent.id)
      : getFindPhotosUrl(selectedEvent.id)
    : '';

  const copyUrl = () => {
    if (!targetUrl) return;
    navigator.clipboard.writeText(targetUrl);
    toast.success(
      qrMode === 'upload'
        ? 'Upload link copied to clipboard'
        : 'Photo search link copied to clipboard'
    );
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) closeGenerateQR();
  };

  const handleCreateFirstEvent = () => {
    closeGenerateQR();
    openCreateEvent();
  };

  return (
    <Dialog open={generateQROpen} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Generate QR Code</DialogTitle>
          <DialogDescription>
            Choose an event and destination to generate a scannable QR code
          </DialogDescription>
        </DialogHeader>

        {eventsLoading && events.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-purple-500" />
            <p className="text-sm text-muted-foreground">Loading your events…</p>
          </div>
        ) : events.length === 0 ? (
          <div className="text-center py-6 space-y-4">
            <p className="text-sm text-muted-foreground">
              No events yet. Create an event first to generate a QR code.
            </p>
            <Button onClick={handleCreateFirstEvent}>
              <Plus className="w-4 h-4 mr-2" />
              Create Event
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <Label htmlFor="qr-modal-event-select">Event</Label>
              <Select value={selectedId} onValueChange={setSelectedId}>
                <SelectTrigger id="qr-modal-event-select" className="mt-1">
                  <SelectValue placeholder="Select event" />
                </SelectTrigger>
                <SelectContent>
                  {events.map((event) => (
                    <SelectItem key={event.id} value={event.id}>
                      {event.name} ({event.date})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>QR Destination</Label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <Button
                  type="button"
                  size="sm"
                  variant={qrMode === 'upload' ? 'default' : 'outline'}
                  onClick={() => setQrMode('upload')}
                >
                  <Upload className="w-4 h-4 mr-1.5" />
                  Guest Upload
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

            {selectedEvent && (
              <>
                <div className="flex justify-center rounded-lg bg-white p-6 border border-gray-200 dark:border-gray-700">
                  <QRCodeSVG
                    id="qr-modal-generate-main"
                    value={targetUrl}
                    size={220}
                    level="M"
                  />
                </div>
                <p className="text-sm font-mono text-gray-500 break-all text-center">
                  {targetUrl}
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={copyUrl}>
                    <Copy className="w-4 h-4 mr-2" />
                    Copy link
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() =>
                      downloadQrSvgAsPng(
                        'qr-modal-generate-main',
                        `qr-${qrMode}-${selectedEvent.name.replace(/\s+/g, '-')}.png`
                      )
                    }
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download QR
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
