"use client";

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import type { Event } from '@/lib/types';
import { Shield } from 'lucide-react';

/** Convert stored ISO instant to value for `<input type="datetime-local" />` in local TZ. */
export function uploadExpiresAtToLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface EventUploadPolicySettingsProps {
  event: Event;
  /** Called with fresh event from API after a successful save */
  onSaved?: (event: Event) => void;
  className?: string;
}

export function EventUploadPolicySettings({
  event,
  onSaved,
  className,
}: EventUploadPolicySettingsProps) {
  const [uploadLinksEnabled, setUploadLinksEnabled] = useState(event.uploadLinksEnabled);
  const [expiresLocal, setExpiresLocal] = useState(() =>
    uploadExpiresAtToLocalInput(event.uploadExpiresAt)
  );
  const [maxFiles, setMaxFiles] = useState(
    event.uploadMaxFilesTotal != null ? String(event.uploadMaxFilesTotal) : ''
  );
  const [newPasscode, setNewPasscode] = useState('');
  const [clearPasscode, setClearPasscode] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setUploadLinksEnabled(event.uploadLinksEnabled);
    setExpiresLocal(uploadExpiresAtToLocalInput(event.uploadExpiresAt));
    setMaxFiles(event.uploadMaxFilesTotal != null ? String(event.uploadMaxFilesTotal) : '');
    setNewPasscode('');
    setClearPasscode(false);
  }, [
    event.id,
    event.uploadLinksEnabled,
    event.uploadExpiresAt,
    event.uploadMaxFilesTotal,
  ]);

  const handleSave = async () => {
    let maxVal: number | null = null;
    if (maxFiles.trim() !== '') {
      const n = parseInt(maxFiles.trim(), 10);
      if (Number.isNaN(n) || n < 0) {
        toast.error('Max uploads must be a non-negative whole number (or leave empty for no limit).');
        return;
      }
      maxVal = n;
    }

    let expiresIso: string | null = null;
    if (expiresLocal.trim() !== '') {
      const d = new Date(expiresLocal);
      if (Number.isNaN(d.getTime())) {
        toast.error('Invalid expiry date.');
        return;
      }
      expiresIso = d.toISOString();
    }

    const body: Record<string, unknown> = {
      uploadLinksEnabled,
      uploadExpiresAt: expiresIso,
      uploadMaxFilesTotal: maxVal,
    };
    if (clearPasscode) body.uploadPasscode = null;
    else if (newPasscode.trim()) body.uploadPasscode = newPasscode.trim();

    setSaving(true);
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(event.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(typeof data?.error === 'string' ? data.error : 'Failed to save settings');
        return;
      }
      toast.success('Guest upload settings saved');
      setNewPasscode('');
      setClearPasscode(false);
      onSaved?.(data as Event);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Shield className="w-5 h-5" />
          Guest upload link
        </CardTitle>
        <CardDescription>
          Control who can upload photos via the public link. Passcodes are stored securely (never shown
          again after saving).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
          <div>
            <Label htmlFor={`upload-enabled-${event.id}`} className="text-sm font-medium">
              Allow guest uploads
            </Label>
            <p className="text-xs text-muted-foreground mt-0.5">
              When off, guests cannot upload even if they have the link.
            </p>
          </div>
          <Switch
            id={`upload-enabled-${event.id}`}
            checked={uploadLinksEnabled}
            onCheckedChange={setUploadLinksEnabled}
          />
        </div>

        <div>
          <Label htmlFor={`upload-expires-${event.id}`}>Stop accepting uploads after (optional)</Label>
          <Input
            id={`upload-expires-${event.id}`}
            type="datetime-local"
            value={expiresLocal}
            onChange={(e) => setExpiresLocal(e.target.value)}
            className="mt-1"
          />
          <p className="text-xs text-muted-foreground mt-1">
            Leave empty for no expiry. Time is in your browser&apos;s local timezone.
          </p>
        </div>

        <div>
          <Label htmlFor={`upload-max-${event.id}`}>Max total uploads (optional)</Label>
          <Input
            id={`upload-max-${event.id}`}
            type="number"
            min={0}
            step={1}
            placeholder="No limit"
            value={maxFiles}
            onChange={(e) => setMaxFiles(e.target.value)}
            className="mt-1"
          />
          <p className="text-xs text-muted-foreground mt-1">
            Caps how many files can be stored for this event. Current: {event.uploads} uploaded.
          </p>
        </div>

        <div className="space-y-2 rounded-lg border p-3">
          <Label>Guest passcode (optional)</Label>
          {event.uploadPasscodeRequired && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              A passcode is set. Enter a new one to replace it, or check “remove passcode” below.
            </p>
          )}
          <Input
            type="password"
            autoComplete="new-password"
            placeholder={event.uploadPasscodeRequired ? 'New passcode' : 'Set a passcode'}
            value={newPasscode}
            onChange={(e) => {
              setNewPasscode(e.target.value);
              if (e.target.value) setClearPasscode(false);
            }}
          />
          <div className="flex items-center gap-2">
            <Checkbox
              id={`clear-pc-${event.id}`}
              checked={clearPasscode}
              onCheckedChange={(c) => {
                setClearPasscode(c === true);
                if (c === true) setNewPasscode('');
              }}
            />
            <Label htmlFor={`clear-pc-${event.id}`} className="text-sm font-normal cursor-pointer">
              Remove passcode
            </Label>
          </div>
        </div>

        <Button type="button" onClick={handleSave} disabled={saving} className="w-full sm:w-auto">
          {saving ? 'Saving…' : 'Save guest upload settings'}
        </Button>
      </CardContent>
    </Card>
  );
}
