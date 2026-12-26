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
import { Copy, Download } from 'lucide-react';
import { useOrganizerModals } from '@/components/organizer-modals-context';
import { toast } from 'sonner';
import type { Event } from '@/lib/types';
import { getCreatedEvents } from '@/lib/organizer-events-storage';
import { MOCK_EVENTS } from '@/lib/mock-data';

function getUploadUrl(eventId: string): string {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/upload/${eventId}`;
  }
  return `/upload/${eventId}`;
}

function downloadQr(elementId: string, fileName: string) {
  const svg = document.getElementById(elementId);
  if (!svg) return;
  const svgData = new XMLSerializer().serializeToString(svg);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const img = new Image();
  img.onload = () => {
    canvas.width = img.width;
    canvas.height = img.height;
    ctx?.drawImage(img, 0, 0);
    const png = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = png;
    a.download = fileName.endsWith('.png') ? fileName : `${fileName.replace(/\s+/g, '-')}.png`;
    a.click();
    toast.success('QR code downloaded');
  };
  img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
}

export function GenerateQRModal() {
  const { generateQROpen, closeGenerateQR } = useOrganizerModals();
  const [events, setEvents] = useState<Event[]>(MOCK_EVENTS);
  const [selectedId, setSelectedId] = useState<string>('');

  useEffect(() => {
    const created = getCreatedEvents();
    const merged = [
      ...created,
      ...MOCK_EVENTS.filter((m) => !created.some((c) => c.id === m.id)),
    ];
    setEvents(merged);
    if (merged.length > 0) {
      setSelectedId((prev) => prev || merged[0].id);
    }
  }, [generateQROpen]); // re-fetch when modal opens

  const selectedEvent = events.find((e) => e.id === selectedId);
  const uploadUrl = selectedEvent ? getUploadUrl(selectedEvent.id) : '';

  const copyUrl = () => {
    if (!uploadUrl) return;
    navigator.clipboard.writeText(uploadUrl);
    toast.success('Upload link copied to clipboard');
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) closeGenerateQR();
  };

  return (
    <Dialog open={generateQROpen} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Generate QR Code</DialogTitle>
          <DialogDescription>
            Choose an event to generate a QR code that links to its photo upload page
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-6">
          <div>
            <Label>Event</Label>
            <Select value={selectedId} onValueChange={setSelectedId}>
              <SelectTrigger className="mt-1">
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

          {selectedEvent && (
            <>
              <div className="flex justify-center rounded-lg bg-white dark:bg-gray-800 p-6 border border-gray-200 dark:border-gray-700">
                <QRCodeSVG
                  id="qr-modal-generate-main"
                  value={uploadUrl}
                  size={220}
                  level="M"
                />
              </div>
              <p className="text-sm font-mono text-gray-500 break-all text-center">
                {uploadUrl}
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
                    downloadQr(
                      'qr-modal-generate-main',
                      `qr-${selectedEvent.name.replace(/\s+/g, '-')}.png`
                    )
                  }
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download QR
                </Button>
              </div>
            </>
          )}

          {events.length === 0 && (
            <p className="text-sm text-gray-500 text-center py-6">
              No events yet. Create an event first to generate a QR code.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
