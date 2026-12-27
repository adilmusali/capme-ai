"use client";

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { uploadExpiresAtToLocalInput } from '@/components/event-upload-policy-settings';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import Link from 'next/link';
import {
  Calendar,
  Plus,
  Search,
  QrCode,
  Download,
  Edit,
  Users,
  Camera,
  Activity,
  ScanLine,
  DollarSign,
  ChevronRight,
  UserCog,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Event } from '@/lib/types';

export default function AdminEventsPage() {
  return (
    <Suspense fallback={null}>
      <AdminEventsPageInner />
    </Suspense>
  );
}

function AdminEventsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get('edit');
  const organizerId = searchParams.get('organizer');

  const [searchTerm, setSearchTerm] = useState('');
  const [events, setEvents] = useState<Event[]>([]);
  const [organizerNames, setOrganizerNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newEventName, setNewEventName] = useState('');
  const [newEventDate, setNewEventDate] = useState('');
  const [newEventBudget, setNewEventBudget] = useState<string>('');
  const [creating, setCreating] = useState(false);

  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  const [editName, setEditName] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editBudget, setEditBudget] = useState<string>('');
  const [editStatus, setEditStatus] = useState<Event['status']>('active');
  const [editUploadLinksEnabled, setEditUploadLinksEnabled] = useState(true);
  const [editExpiresLocal, setEditExpiresLocal] = useState('');
  const [editMaxFiles, setEditMaxFiles] = useState('');
  const [editNewPasscode, setEditNewPasscode] = useState('');
  const [editClearPasscode, setEditClearPasscode] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [eventsRes, organizersRes] = await Promise.all([
          fetch('/api/admin/events'),
          fetch('/api/admin/organizers'),
        ]);
        if (!eventsRes.ok) throw new Error('Failed to fetch events');
        const eventsData = await eventsRes.json();
        if (!cancelled) setEvents(Array.isArray(eventsData) ? eventsData : []);

        const names: Record<string, string> = {};
        if (organizersRes.ok) {
          const organizers = await organizersRes.json().catch(() => []);
          for (const o of organizers) {
            if (o?.id) names[o.id] = o.full_name?.trim() || o.email || 'Unknown';
          }
        }
        if (!cancelled) setOrganizerNames(names);
      } catch {
        if (!cancelled) setEvents([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Open edit modal when ?edit=id is in URL
  useEffect(() => {
    if (!editId || loading || events.length === 0) return;
    const event = events.find((e) => e.id === editId);
    if (event) openEditModal(event);
  }, [editId, loading, events]);

  const filteredEvents = events.filter((event) => {
    const matchesSearch = event.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesOrganizer = !organizerId || event.organizerId === organizerId;
    return matchesSearch && matchesOrganizer;
  });

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventName.trim() || !newEventDate) {
      toast.error('Please fill in all fields');
      return;
    }
    setCreating(true);
    try {
      const body: { name: string; date: string; budget?: number | null } = {
        name: newEventName.trim(),
        date: newEventDate,
      };
      if (newEventBudget.trim() !== '') {
        const b = Number(newEventBudget);
        if (!Number.isNaN(b) && b >= 0) body.budget = b;
      }
      const res = await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 401) {
          toast.error('Please sign in to create an event.');
          return;
        }
        toast.error(data?.error ?? 'Failed to create event.');
        return;
      }

      setEvents((prev) => [data, ...prev]);
      setNewEventName('');
      setNewEventDate('');
      setNewEventBudget('');
      setIsCreateModalOpen(false);
      toast.success('Event created successfully!');
    } finally {
      setCreating(false);
    }
  };

  const closeEditModal = () => {
    setEditingEvent(null);
    if (searchParams.has('edit')) {
      const nextParams = new URLSearchParams(searchParams.toString());
      nextParams.delete('edit');
      const query = nextParams.toString();
      router.replace(query ? `/admin/events?${query}` : '/admin/events');
    }
  };

  const openEditModal = (event: Event) => {
    setEditingEvent(event);
    setEditName(event.name);
    setEditDate(event.date);
    setEditBudget(event.budget != null ? String(event.budget) : '');
    setEditStatus(event.status);
    setEditUploadLinksEnabled(event.uploadLinksEnabled);
    setEditExpiresLocal(uploadExpiresAtToLocalInput(event.uploadExpiresAt));
    setEditMaxFiles(event.uploadMaxFilesTotal != null ? String(event.uploadMaxFilesTotal) : '');
    setEditNewPasscode('');
    setEditClearPasscode(false);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEvent) return;
    if (!editName.trim() || !editDate) {
      toast.error('Name and date are required');
      return;
    }
    setSavingEdit(true);
    try {
      const body: Record<string, unknown> = {
        name: editName.trim(),
        date: editDate,
        status: editStatus,
        uploadLinksEnabled: editUploadLinksEnabled,
      };
      if (editBudget.trim() !== '') {
        const b = Number(editBudget);
        if (!Number.isNaN(b) && b >= 0) body.budget = b;
      } else {
        body.budget = null;
      }

      if (editExpiresLocal.trim() === '') {
        body.uploadExpiresAt = null;
      } else {
        const d = new Date(editExpiresLocal);
        if (Number.isNaN(d.getTime())) {
          toast.error('Invalid guest upload expiry date');
          setSavingEdit(false);
          return;
        }
        body.uploadExpiresAt = d.toISOString();
      }

      if (editMaxFiles.trim() === '') {
        body.uploadMaxFilesTotal = null;
      } else {
        const n = parseInt(editMaxFiles.trim(), 10);
        if (Number.isNaN(n) || n < 0) {
          toast.error('Max uploads must be a non-negative whole number or empty');
          setSavingEdit(false);
          return;
        }
        body.uploadMaxFilesTotal = n;
      }

      if (editClearPasscode) body.uploadPasscode = null;
      else if (editNewPasscode.trim()) body.uploadPasscode = editNewPasscode.trim();

      const res = await fetch(`/api/events/${encodeURIComponent(editingEvent.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 401) {
          toast.error('Please sign in to update events.');
          return;
        }
        toast.error(data?.error ?? 'Failed to update event.');
        return;
      }

      setEvents((prev) =>
        prev.map((ev) => (ev.id === editingEvent.id ? (data as Event) : ev))
      );
      closeEditModal();
      toast.success('Event updated.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExport = () => {
    const headers = ['id', 'name', 'date', 'status', 'uploads', 'claims', 'revenue', 'qrScans', 'budget', 'organizerId', 'uploadUrl'];
    const rows = filteredEvents.map((ev) =>
      [
        ev.id,
        ev.name,
        ev.date,
        ev.status,
        ev.uploads,
        ev.claims,
        ev.revenue,
        ev.qrScans ?? 0,
        ev.budget ?? '',
        ev.organizerId ?? '',
        getUploadUrl(ev.id),
      ].map((v) => (typeof v === 'string' && v.includes(',') ? `"${v}"` : v))
    );
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `events-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Events exported as CSV.');
  };

  const copyQrCode = (event: Event) => {
    const url = getUploadUrl(event.id);
    navigator.clipboard.writeText(url);
    toast.success('Upload URL copied to clipboard!');
  };

  return (
    <>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">Events</h1>
            <p className="text-gray-600 dark:text-gray-300">
              Manage your events and photo collections
            </p>
          </div>

          <div className="flex gap-2">
            <Button variant="outline" onClick={handleExport} disabled={loading || filteredEvents.length === 0}>
              <Download className="w-4 h-4 mr-2" />
              Export CSV
            </Button>
            <Dialog open={isCreateModalOpen} onOpenChange={setIsCreateModalOpen}>
              <DialogTrigger asChild>
                <Button className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white">
                  <Plus className="w-4 h-4 mr-2" />
                  Create Event
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Create New Event</DialogTitle>
                  <DialogDescription>
                    Create a new event to start collecting photos. It will appear for organizers and guests.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleCreateEvent} className="space-y-4 py-4">
                  <div>
                    <Label htmlFor="eventName">Event Name</Label>
                    <Input
                      id="eventName"
                      value={newEventName}
                      onChange={(e) => setNewEventName(e.target.value)}
                      placeholder="Enter event name"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="eventDate">Event Date</Label>
                    <Input
                      id="eventDate"
                      type="date"
                      value={newEventDate}
                      onChange={(e) => setNewEventDate(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="eventBudget">Budget (optional)</Label>
                    <Input
                      id="eventBudget"
                      type="number"
                      min={0}
                      step={0.01}
                      placeholder="e.g. 1500"
                      value={newEventBudget}
                      onChange={(e) => setNewEventBudget(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsCreateModalOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" disabled={creating}>
                      {creating ? 'Creating…' : 'Create Event'}
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {/* Search and filters */}
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative max-w-md flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
            <Input
              placeholder="Search events..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
          {organizerId && (
            <Link href="/admin/events">
              <Button variant="outline" size="sm">
                Clear organizer filter
              </Button>
            </Link>
          )}
        </div>

        {/* Loading */}
        {loading && (
          <div className="text-center py-12 text-gray-500 dark:text-gray-400">
            Loading events…
          </div>
        )}

        {/* Events Grid */}
        {!loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredEvents.map((event) => (
              <Card
                key={event.id}
                className="relative group hover:shadow-lg transition-shadow bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20"
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <CardTitle className="text-lg">{event.name}</CardTitle>
                      <CardDescription className="flex items-center gap-1 mt-1">
                        <Calendar className="w-4 h-4" />
                        {event.date}
                      </CardDescription>
                    </div>
                    <Badge
                      variant="secondary"
                      className={`text-white ${getStatusColor(event.status)}`}
                    >
                      {event.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Stats */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 rounded-lg p-2 shadow-lg shadow-black/5 dark:shadow-black/20">
                      <Camera className="w-4 h-4 mx-auto mb-1 text-purple-500" />
                      <div className="text-sm font-medium">{event.uploads}</div>
                      <div className="text-xs text-gray-500">Photos</div>
                    </div>
                    <div className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 rounded-lg p-2 shadow-lg shadow-black/5 dark:shadow-black/20">
                      <Users className="w-4 h-4 mx-auto mb-1 text-cyan-500" />
                      <div className="text-sm font-medium">{event.claims}</div>
                      <div className="text-xs text-gray-500">Claims</div>
                    </div>
                    <div className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 rounded-lg p-2 shadow-lg shadow-black/5 dark:shadow-black/20">
                      <Activity className="w-4 h-4 mx-auto mb-1 text-green-500" />
                      <div className="text-sm font-medium">${event.revenue}</div>
                      <div className="text-xs text-gray-500">Revenue</div>
                    </div>
                    <div className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 rounded-lg p-2 shadow-lg shadow-black/5 dark:shadow-black/20">
                      <ScanLine className="w-4 h-4 mx-auto mb-1 text-orange-500" />
                      <div className="text-sm font-medium">{event.qrScans ?? 0}</div>
                      <div className="text-xs text-gray-500">QR Scans</div>
                    </div>
                  </div>

                  {/* Budget & Organizer */}
                  <div className="flex flex-wrap gap-4 text-sm">
                    <div className="flex items-center gap-1.5">
                      <DollarSign className="w-4 h-4 text-gray-500" />
                      <span className="text-gray-600 dark:text-gray-400">Budget:</span>
                      <span>{event.budget != null ? `$${event.budget}` : '—'}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <UserCog className="w-4 h-4 text-gray-500" />
                      <span className="text-gray-600 dark:text-gray-400">Organizer:</span>
                      {event.organizerId ? (
                        <>
                          <span className="truncate max-w-[140px]" title={organizerNames[event.organizerId] ?? event.organizerId}>
                            {organizerNames[event.organizerId] ?? 'Unknown'}
                          </span>
                          <Link
                            href={`/admin/organizers?highlight=${encodeURIComponent(event.organizerId)}`}
                            className="text-purple-600 dark:text-purple-400 hover:underline shrink-0"
                            title="View organizer"
                          >
                            View
                          </Link>
                        </>
                      ) : (
                        <span>—</span>
                      )}
                    </div>
                  </div>

                  {/* Upload URL */}
                  <div className="bg-gradient-to-r from-purple-100 to-cyan-100 dark:from-purple-900/20 dark:to-cyan-900/20 rounded-lg p-3">
                    <div className="flex items-center gap-2 mb-2">
                      <QrCode className="w-4 h-4 text-purple-600" />
                      <span className="text-sm font-medium">Upload URL</span>
                    </div>
                    <div className="text-xs font-mono bg-white dark:bg-gray-800 rounded px-2 py-1 break-all">
                      {getUploadUrl(event.id)}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => copyQrCode(event)}
                      className="w-full mt-2 text-xs"
                    >
                      Copy URL
                    </Button>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/admin/events/${encodeURIComponent(event.id)}`} className="flex-1 min-w-0">
                      <Button variant="default" size="sm" className="w-full bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white">
                        View Details
                        <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </Link>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEditModal(event)}
                    >
                      <Edit className="w-4 h-4 mr-1" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleExport}
                    >
                      <Download className="w-4 h-4 mr-1" />
                      Export
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Empty State */}
        {!loading && filteredEvents.length === 0 && (
          <Card className="text-center py-12">
            <CardContent>
              <Calendar className="w-12 h-12 mx-auto mb-4 text-gray-400" />
              <h3 className="text-lg font-medium mb-2">No Events Found</h3>
              <p className="text-gray-500 mb-4">
                {searchTerm
                  ? 'No events match your search criteria.'
                  : 'Create your first event to get started.'}
              </p>
              {!searchTerm && (
                <Button onClick={() => setIsCreateModalOpen(true)}>
                  <Plus className="w-4 h-4 mr-2" />
                  Create Event
                </Button>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Edit Event Dialog */}
      <Dialog open={!!editingEvent} onOpenChange={(open) => !open && closeEditModal()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Event</DialogTitle>
            <DialogDescription>
              Update event details and guest upload link policy.
            </DialogDescription>
          </DialogHeader>
          {editingEvent && (
            <form onSubmit={handleSaveEdit} className="space-y-4 py-4">
              <div>
                <Label htmlFor="editName">Event Name</Label>
                <Input
                  id="editName"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Event name"
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="editDate">Event Date</Label>
                <Input
                  id="editDate"
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Status</Label>
                <Select
                  value={editStatus}
                  onValueChange={(v) => setEditStatus(v as Event['status'])}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="editBudget">Budget (optional)</Label>
                <Input
                  id="editBudget"
                  type="number"
                  min={0}
                  step={0.01}
                  placeholder="e.g. 1500"
                  value={editBudget}
                  onChange={(e) => setEditBudget(e.target.value)}
                  className="mt-1"
                />
              </div>

              <div className="rounded-lg border p-3 space-y-3">
                <p className="text-sm font-medium">Guest upload link</p>
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="editUploadOn" className="text-sm font-normal">
                    Allow guest uploads
                  </Label>
                  <Switch
                    id="editUploadOn"
                    checked={editUploadLinksEnabled}
                    onCheckedChange={setEditUploadLinksEnabled}
                  />
                </div>
                <div>
                  <Label htmlFor="editUploadExpires">Uploads stop after (local time, optional)</Label>
                  <Input
                    id="editUploadExpires"
                    type="datetime-local"
                    value={editExpiresLocal}
                    onChange={(e) => setEditExpiresLocal(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="editUploadMax">Max total uploads (optional)</Label>
                  <Input
                    id="editUploadMax"
                    type="number"
                    min={0}
                    step={1}
                    placeholder="No limit"
                    value={editMaxFiles}
                    onChange={(e) => setEditMaxFiles(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="editNewPc">New guest passcode (optional)</Label>
                  <Input
                    id="editNewPc"
                    type="password"
                    autoComplete="new-password"
                    value={editNewPasscode}
                    onChange={(e) => {
                      setEditNewPasscode(e.target.value);
                      if (e.target.value) setEditClearPasscode(false);
                    }}
                    className="mt-1"
                  />
                  <div className="flex items-center gap-2 mt-2">
                    <Checkbox
                      id="editClearPc"
                      checked={editClearPasscode}
                      onCheckedChange={(c) => {
                        setEditClearPasscode(c === true);
                        if (c === true) setEditNewPasscode('');
                      }}
                    />
                    <Label htmlFor="editClearPc" className="text-sm font-normal cursor-pointer">
                      Remove passcode
                    </Label>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={closeEditModal}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={savingEdit}>
                  {savingEdit ? 'Saving…' : 'Save'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function getStatusColor(status: string) {
  switch (status) {
    case 'active':
      return 'bg-green-500';
    case 'completed':
      return 'bg-blue-500';
    case 'draft':
      return 'bg-gray-500';
    default:
      return 'bg-gray-500';
  }
}

function getUploadUrl(eventId: string): string {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/upload/${eventId}`;
  }
  return `/upload/${eventId}`;
}
