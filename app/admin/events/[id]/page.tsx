"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Calendar,
  Camera,
  Users,
  Activity,
  ScanLine,
  DollarSign,
  QrCode,
  UserCog,
  ArrowLeft,
  Edit,
  ChevronRight,
} from 'lucide-react';
import { AdminLayout } from '@/components/admin-layout';
import { toast } from 'sonner';
import type { Event } from '@/lib/types';
import { EventUploadPolicySettings } from '@/components/event-upload-policy-settings';
import { getGuestUploadLinkStatus } from '@/lib/upload-link-status';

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

function getBudgetStatus(event: Event): { label: string; color: string } {
  if (event.budget == null) return { label: 'No budget set', color: 'text-gray-500' };
  if (event.revenue <= event.budget) return { label: 'On or under budget', color: 'text-green-600 dark:text-green-400' };
  return { label: 'Over budget', color: 'text-amber-600 dark:text-amber-400' };
}

export default function AdminEventDetailsPage() {
  const params = useParams();
  const eventId = (params?.id as string) || '';

  const [event, setEvent] = useState<Event | null>(null);
  const [organizerName, setOrganizerName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!eventId) {
      setError('Invalid event');
      setLoading(false);
      return;
    }
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}`);
        if (res.status === 404) {
          setError('Event not found');
          setEvent(null);
          return;
        }
        if (!res.ok) throw new Error('Failed to fetch event');
        const data = await res.json();
        if (!cancelled) {
          setEvent(data);
          setError(null);
          if (data?.organizerId) {
            const orgRes = await fetch('/api/admin/organizers');
            if (orgRes.ok && !cancelled) {
              const organizers = await orgRes.json().catch(() => []);
              const o = organizers.find((x: { id: string }) => x.id === data.organizerId);
              setOrganizerName(o?.full_name?.trim() || o?.email || null);
            }
          } else {
            setOrganizerName(null);
          }
        }
      } catch {
        if (!cancelled) {
          setError('Failed to load event');
          setEvent(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [eventId]);

  const copyUploadUrl = () => {
    if (!event) return;
    const url = getUploadUrl(event.id);
    navigator.clipboard.writeText(url);
    toast.success('Upload URL copied to clipboard');
  };

  if (loading) {
    return (
      <AdminLayout>
        <div className="flex items-center justify-center py-24">
          <div className="flex flex-col items-center gap-3">
            <Calendar className="w-10 h-10 animate-pulse text-purple-500" />
            <p className="text-sm text-gray-500 dark:text-gray-400">Loading event...</p>
          </div>
        </div>
      </AdminLayout>
    );
  }

  if (error || !event) {
    return (
      <AdminLayout>
        <Card className="max-w-md mx-auto mt-8">
          <CardHeader>
            <CardTitle className="text-destructive">{error || 'Event not found'}</CardTitle>
            <CardDescription>
              The event may have been removed or the link is incorrect.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/admin/events">
              <Button variant="outline">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to Events
              </Button>
            </Link>
          </CardContent>
        </Card>
      </AdminLayout>
    );
  }

  const budgetStatus = getBudgetStatus(event);

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
          <Link href="/admin/dashboard" className="hover:text-purple-600 dark:hover:text-purple-400">
            Admin
          </Link>
          <ChevronRight className="w-4 h-4" />
          <Link href="/admin/events" className="hover:text-purple-600 dark:hover:text-purple-400">
            Events
          </Link>
          <ChevronRight className="w-4 h-4" />
          <span className="font-medium text-gray-900 dark:text-gray-100 truncate max-w-[200px]">
            {event.name}
          </span>
        </nav>

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-bold">{event.name}</h1>
              <Badge
                variant="secondary"
                className={`text-white ${getStatusColor(event.status)}`}
              >
                {event.status}
              </Badge>
            </div>
            <p className="flex items-center gap-1.5 mt-1 text-gray-600 dark:text-gray-300">
              <Calendar className="w-4 h-4" />
              {event.date}
            </p>
          </div>
          <div className="flex gap-2">
            <Link href="/admin/events">
              <Button variant="outline">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to Events
              </Button>
            </Link>
            <Link href={`/admin/events?edit=${encodeURIComponent(event.id)}`}>
              <Button variant="outline">
                <Edit className="w-4 h-4 mr-2" />
                Edit Event
              </Button>
            </Link>
          </div>
        </div>

        {/* Main analytics grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-gray-600 dark:text-gray-400 flex items-center gap-2">
                <Camera className="w-4 h-4 text-purple-500" />
                Photos
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{event.uploads}</p>
              <p className="text-xs text-gray-500 mt-1">Total uploads for this event</p>
            </CardContent>
          </Card>

          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-gray-600 dark:text-gray-400 flex items-center gap-2">
                <Users className="w-4 h-4 text-cyan-500" />
                Claims
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{event.claims}</p>
              <p className="text-xs text-gray-500 mt-1">Photo download claims</p>
            </CardContent>
          </Card>

          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-gray-600 dark:text-gray-400 flex items-center gap-2">
                <ScanLine className="w-4 h-4 text-orange-500" />
                QR Scans
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{event.qrScans ?? 0}</p>
              <p className="text-xs text-gray-500 mt-1">QR code scans / link visits</p>
            </CardContent>
          </Card>

          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-gray-600 dark:text-gray-400 flex items-center gap-2">
                <Activity className="w-4 h-4 text-green-500" />
                Revenue
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">${event.revenue}</p>
              <p className="text-xs text-gray-500 mt-1">Total revenue from claims</p>
            </CardContent>
          </Card>
        </div>

        {/* Budget & Organizer */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="w-5 h-5" />
                Budget Overview
              </CardTitle>
              <CardDescription>
                Compare planned budget with actual revenue
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-gray-600 dark:text-gray-400">Budget</span>
                <span className="font-medium">
                  {event.budget != null ? `$${event.budget}` : '—'}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-600 dark:text-gray-400">Revenue</span>
                <span className="font-medium">${event.revenue}</span>
              </div>
              {event.budget != null && (
                <div className="pt-3 border-t">
                  <span className={`text-sm font-medium ${budgetStatus.color}`}>
                    {budgetStatus.label}
                  </span>
                  <p className="text-xs text-gray-500 mt-1">
                    {event.revenue <= (event.budget ?? 0)
                      ? `$${((event.budget ?? 0) - event.revenue).toFixed(2)} under budget`
                      : `$${(event.revenue - (event.budget ?? 0)).toFixed(2)} over budget`}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserCog className="w-5 h-5" />
                Organizer
              </CardTitle>
              <CardDescription>
                Event owner / creator
              </CardDescription>
            </CardHeader>
            <CardContent>
              {event.organizerId ? (
                <div>
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                    {organizerName ?? 'Unknown'}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-mono truncate mt-0.5">
                    {event.organizerId}
                  </p>
                  <Link href={`/admin/organizers?highlight=${encodeURIComponent(event.organizerId)}`} className="inline-block mt-2">
                    <Button variant="outline" size="sm">
                      View in Organizers
                      <ChevronRight className="w-4 h-4 ml-1" />
                    </Button>
                  </Link>
                </div>
              ) : (
                <p className="text-gray-500 dark:text-gray-400">No organizer assigned</p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Upload URL / QR */}
        <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <QrCode className="w-5 h-5" />
                Upload URL
              </CardTitle>
              <Badge variant="outline">{getGuestUploadLinkStatus(event).label}</Badge>
            </div>
            <CardDescription>
              Share this link or use it in a QR code so guests can upload photos
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 text-sm font-mono bg-gray-100 dark:bg-gray-800 rounded-lg px-3 py-2 break-all">
                {getUploadUrl(event.id)}
              </div>
              <Button onClick={copyUploadUrl} variant="outline" className="sm:w-auto">
                Copy URL
              </Button>
            </div>
          </CardContent>
        </Card>

        <EventUploadPolicySettings
          event={event}
          onSaved={(updated) => setEvent(updated)}
          className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20"
        />
      </div>
    </AdminLayout>
  );
}
