"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Search,
  UserCog,
  Calendar,
  DollarSign,
  Mail,
  ChevronRight,
  BarChart3,
} from 'lucide-react';
import { AdminLayout } from '@/components/admin-layout';
import type { OrganizerWithStats } from '@/app/api/admin/organizers/route';

function getStatusColor(status: string) {
  switch (status) {
    case 'active':
      return 'bg-green-500';
    case 'inactive':
      return 'bg-yellow-500';
    case 'suspended':
      return 'bg-red-500';
    default:
      return 'bg-gray-500';
  }
}

function formatDate(dateString: string) {
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function AdminOrganizersPage() {
  const [organizers, setOrganizers] = useState<OrganizerWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/admin/organizers');
        if (res.status === 403) {
          setError('You do not have permission to view organizers');
          setOrganizers([]);
          return;
        }
        if (!res.ok) throw new Error('Failed to fetch organizers');
        const data = await res.json();
        if (!cancelled) setOrganizers(Array.isArray(data) ? data : []);
      } catch {
        if (!cancelled) {
          setError('Failed to load organizers');
          setOrganizers([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const filteredOrganizers = organizers.filter(
    (o) =>
      (o.full_name ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (o.email ?? '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-3xl font-bold">Organizers</h1>
          <p className="text-gray-600 dark:text-gray-300 mt-1">
            View event organizers and their activity
          </p>
        </div>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
          <Input
            placeholder="Search by name or email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>

        {/* Loading */}
        {loading && (
          <div className="text-center py-12 text-gray-500 dark:text-gray-400">
            Loading organizers…
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <Card>
            <CardContent className="py-8 text-center">
              <p className="text-destructive">{error}</p>
            </CardContent>
          </Card>
        )}

        {/* Organizers Grid */}
        {!loading && !error && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredOrganizers.map((org) => (
              <Card
                key={org.id}
                className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20"
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      <CardTitle className="text-lg truncate">
                        {org.full_name || 'Unnamed Organizer'}
                      </CardTitle>
                      <CardDescription className="flex items-center gap-1.5 mt-1 truncate">
                        <Mail className="w-4 h-4 flex-shrink-0" />
                        {org.email ?? '—'}
                      </CardDescription>
                    </div>
                    <Badge
                      variant="secondary"
                      className={`text-white flex-shrink-0 ${getStatusColor(org.status)}`}
                    >
                      {org.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Stats */}
                  <div className="grid grid-cols-2 gap-2 text-center">
                    <div className="bg-white/70 dark:bg-zinc-800/70 rounded-lg p-2 border border-gray-200/80 dark:border-white/15">
                      <Calendar className="w-4 h-4 mx-auto mb-1 text-purple-500" />
                      <div className="text-sm font-medium">{org.event_count}</div>
                      <div className="text-xs text-gray-500">Events</div>
                    </div>
                    <div className="bg-white/70 dark:bg-zinc-800/70 rounded-lg p-2 border border-gray-200/80 dark:border-white/15">
                      <DollarSign className="w-4 h-4 mx-auto mb-1 text-green-500" />
                      <div className="text-sm font-medium">${org.total_revenue}</div>
                      <div className="text-xs text-gray-500">Revenue</div>
                    </div>
                  </div>

                  <div className="text-xs text-gray-500">
                    Joined {formatDate(org.created_at)}
                  </div>

                  {/* Actions */}
                  <div className="flex gap-2">
                    <Link href={`/admin/events?organizer=${encodeURIComponent(org.id)}`} className="flex-1">
                      <Button variant="outline" size="sm" className="w-full">
                        <BarChart3 className="w-4 h-4 mr-1" />
                        View Events
                        <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && filteredOrganizers.length === 0 && (
          <Card className="text-center py-12">
            <CardContent>
              <UserCog className="w-12 h-12 mx-auto mb-4 text-gray-400" />
              <h3 className="text-lg font-medium mb-2">No Organizers Found</h3>
              <p className="text-gray-500">
                {searchTerm
                  ? 'No organizers match your search.'
                  : 'No organizers have signed up yet.'}
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}
