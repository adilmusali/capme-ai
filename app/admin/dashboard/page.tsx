"use client";

import { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Camera,
  DollarSign,
  Zap,
  Calendar,
  TrendingUp,
  Activity,
  Eye,
  Star,
  AlertCircle,
  CheckCircle2,
  Users,
  Shield,
  BarChart3,
  Server,
  Settings,
  CreditCard,
  Download,
} from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { OverviewChart } from '@/components/overview-chart';
import { RecentActivity, type ActivityItem } from '@/components/recent-activity';
import type { Claim, Event, Payment } from '@/lib/types';
import type { AdminUser } from '@/lib/admin-users-storage';
import {
  ANALYTICS_TIME_RANGES,
  escapeCsvCell,
  filterByTimeRange,
  formatPeriodDelta,
  type AnalyticsTimeRange,
} from '@/lib/analytics';

interface HealthPayload {
  status: 'ok' | 'degraded';
  timestamp: string;
  version: string;
  checks: {
    env: 'ok' | 'degraded' | 'skipped';
    database: 'ok' | 'degraded' | 'skipped';
  };
}

function formatRelativeTime(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  const diffMs = Date.now() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} minute${diffMins !== 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours !== 1 ? 's' : ''} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays !== 1 ? 's' : ''} ago`;
  return d.toLocaleDateString();
}

function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const csv = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AdminDashboard() {
  const [timeRange, setTimeRange] = useState<AnalyticsTimeRange>('30d');
  const [events, setEvents] = useState<Event[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [healthLatencyMs, setHealthLatencyMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const healthStart = performance.now();
      try {
        const [eventsRes, claimsRes, paymentsRes, usersRes, healthRes] = await Promise.all([
          fetch('/api/admin/events'),
          fetch('/api/admin/claims'),
          fetch('/api/admin/payments'),
          fetch('/api/admin/users'),
          fetch('/api/health', { cache: 'no-store' }),
        ]);
        const elapsed = Math.round(performance.now() - healthStart);

        const [eventsData, claimsData, paymentsData, usersData, healthData] = await Promise.all([
          eventsRes.ok ? eventsRes.json().catch(() => []) : [],
          claimsRes.ok ? claimsRes.json().catch(() => []) : [],
          paymentsRes.ok ? paymentsRes.json().catch(() => []) : [],
          usersRes.ok ? usersRes.json().catch(() => []) : [],
          healthRes.json().catch(() => null),
        ]);

        if (!cancelled) {
          setEvents(Array.isArray(eventsData) ? eventsData : []);
          setClaims(Array.isArray(claimsData) ? claimsData : []);
          setPayments(Array.isArray(paymentsData) ? paymentsData : []);
          setUsers(Array.isArray(usersData) ? usersData : []);
          setHealth(healthData && typeof healthData.status === 'string' ? healthData : null);
          setHealthLatencyMs(elapsed);
        }
      } catch {
        if (!cancelled) {
          setEvents([]);
          setClaims([]);
          setPayments([]);
          setUsers([]);
          setHealth(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const eventWindows = useMemo(
    () => filterByTimeRange(events, (e) => e.date, timeRange),
    [events, timeRange]
  );
  const claimWindows = useMemo(
    () => filterByTimeRange(claims, (c) => c.createdAt, timeRange),
    [claims, timeRange]
  );
  const paymentWindows = useMemo(
    () =>
      filterByTimeRange(
        payments.filter((p) => p.status === 'succeeded'),
        (p) => p.createdAt,
        timeRange
      ),
    [payments, timeRange]
  );

  const rangedPhotos = useMemo(
    () => eventWindows.current.reduce((s, e) => s + (e.uploads ?? 0), 0),
    [eventWindows]
  );
  const prevPhotos = useMemo(
    () => eventWindows.previous.reduce((s, e) => s + (e.uploads ?? 0), 0),
    [eventWindows]
  );
  const rangedRevenue = useMemo(
    () => paymentWindows.current.reduce((s, p) => s + p.amount, 0),
    [paymentWindows]
  );
  const prevRevenue = useMemo(
    () => paymentWindows.previous.reduce((s, p) => s + p.amount, 0),
    [paymentWindows]
  );

  const activeEvents = useMemo(() => events.filter((e) => e.status === 'active').length, [events]);
  const allTimeRevenue = useMemo(
    () => payments.filter((p) => p.status === 'succeeded').reduce((s, p) => s + p.amount, 0),
    [payments]
  );
  const recentEventsList = useMemo(() => events.slice(0, 6), [events]);

  const stats = useMemo(() => {
    const eventsDelta = formatPeriodDelta(eventWindows.current.length, eventWindows.previous.length);
    const photosDelta = formatPeriodDelta(rangedPhotos, prevPhotos);
    const revDelta = formatPeriodDelta(rangedRevenue, prevRevenue);
    const claimsDelta = formatPeriodDelta(claimWindows.current.length, claimWindows.previous.length);

    return [
      {
        title: 'Events in Range',
        value: loading ? '—' : String(eventWindows.current.length),
        change: loading ? '' : eventsDelta.label,
        changeType: eventsDelta.changeType,
        icon: Calendar,
        color: 'text-blue-500',
      },
      {
        title: 'Photos Processed',
        value: loading ? '—' : rangedPhotos.toLocaleString(),
        change: loading ? '' : photosDelta.label,
        changeType: photosDelta.changeType,
        icon: Camera,
        color: 'text-purple-500',
      },
      {
        title: 'Revenue',
        value: loading ? '—' : `$${rangedRevenue.toFixed(2)}`,
        change: loading ? '' : revDelta.label,
        changeType: revDelta.changeType,
        icon: DollarSign,
        color: 'text-green-500',
      },
      {
        title: 'Photo Claims',
        value: loading ? '—' : claimWindows.current.length.toLocaleString(),
        change: loading ? '' : claimsDelta.label,
        changeType: claimsDelta.changeType,
        icon: Zap,
        color: 'text-orange-500',
      },
    ];
  }, [
    loading,
    eventWindows,
    rangedPhotos,
    prevPhotos,
    rangedRevenue,
    prevRevenue,
    claimWindows,
  ]);

  const quickStats = useMemo(
    () => [
      { label: 'Active Events', value: loading ? '—' : String(activeEvents), icon: Activity },
      { label: 'Total Claims', value: loading ? '—' : String(claims.length), icon: Eye },
      {
        label: 'All-Time Revenue',
        value: loading ? '—' : `$${allTimeRevenue.toFixed(2)}`,
        icon: TrendingUp,
      },
      { label: 'Total Users', value: loading ? '—' : String(users.length), icon: Star },
    ],
    [loading, activeEvents, claims.length, allTimeRevenue, users.length]
  );

  const systemStats = useMemo(() => {
    const apiValue = loading
      ? 'Checking…'
      : health
        ? `${health.status === 'ok' ? 'Operational' : 'Degraded'}${healthLatencyMs != null ? ` (${healthLatencyMs}ms)` : ''}`
        : 'Unavailable';
    const dbState = health?.checks.database;
    const dbValue = loading
      ? 'Checking…'
      : dbState === 'ok'
        ? 'Connected'
        : dbState === 'degraded'
          ? 'Degraded'
          : 'Skipped';
    const envState = health?.checks.env;
    const envValue = loading
      ? 'Checking…'
      : envState === 'ok'
        ? 'Configured'
        : envState === 'degraded'
          ? 'Missing keys'
          : 'Unknown';
    const versionValue = loading ? '—' : health?.version || 'unknown';

    return [
      { label: 'API Status', value: apiValue, icon: Server },
      { label: 'Database Health', value: dbValue, icon: BarChart3 },
      { label: 'Environment Config', value: envValue, icon: Shield },
      { label: 'Build Version', value: versionValue, icon: Zap },
    ];
  }, [loading, health, healthLatencyMs]);

  const activityItems = useMemo((): ActivityItem[] => {
    const combined: { date: string; item: ActivityItem }[] = [];

    payments.slice(0, 8).forEach((p) => {
      combined.push({
        date: p.createdAt,
        item: {
          id: `pay-${p.id}`,
          type: p.status,
          message: `Payment $${p.amount.toFixed(2)}${p.userEmail ? ` from ${p.userEmail}` : ''}${p.eventName ? ` (${p.eventName})` : ''}`,
          time: formatRelativeTime(p.createdAt),
          icon: CreditCard,
        },
      });
    });

    claims.slice(0, 8).forEach((c) => {
      combined.push({
        date: c.createdAt,
        item: {
          id: `claim-${c.id}`,
          type: 'claim',
          message: `Claim (${c.status}) by ${c.userEmail} for ${c.eventName}`,
          time: formatRelativeTime(c.createdAt),
          icon: Eye,
        },
      });
    });

    events.slice(0, 6).forEach((e) => {
      combined.push({
        date: e.date,
        item: {
          id: `event-${e.id}`,
          type: e.status,
          message: `Event: ${e.name} (${e.uploads ?? 0} photos)`,
          time: formatRelativeTime(e.date),
          icon: Calendar,
        },
      });
    });

    combined.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return combined.slice(0, 10).map((entry) => entry.item);
  }, [payments, claims, events]);

  const systemAlerts = useMemo(() => {
    const alerts: {
      id: string;
      severity: 'warning' | 'info';
      title: string;
      description: string;
      href?: string;
      cta?: string;
    }[] = [];

    if (!loading && health && health.status !== 'ok') {
      alerts.push({
        id: 'health-degraded',
        severity: 'warning',
        title: 'Health check reported degraded status',
        description: `Environment: ${health.checks.env}, Database: ${health.checks.database}. Inspect server logs and environment variables.`,
      });
    }

    const pendingClaimsCount = claims.filter((c) => c.status === 'pending').length;
    if (pendingClaimsCount > 0) {
      alerts.push({
        id: 'pending-claims',
        severity: 'info',
        title: `${pendingClaimsCount} photo claim${pendingClaimsCount === 1 ? '' : 's'} pending review`,
        description: 'Review pending guest claims to approve or reject photo fulfillment.',
        href: '/admin/claims',
        cta: 'Review Claims',
      });
    }

    const failedOrRefunded = payments.filter(
      (p) => p.status === 'failed' || p.status === 'refunded'
    ).length;
    if (failedOrRefunded > 0) {
      alerts.push({
        id: 'payment-exceptions',
        severity: 'warning',
        title: `${failedOrRefunded} failed or refunded payment${failedOrRefunded === 1 ? '' : 's'}`,
        description: 'Check Stripe reconciliation and refund records in Payments.',
        href: '/admin/payments',
        cta: 'View Payments',
      });
    }

    const suspendedUsersCount = users.filter((u) => u.status === 'suspended').length;
    if (suspendedUsersCount > 0) {
      alerts.push({
        id: 'suspended-users',
        severity: 'info',
        title: `${suspendedUsersCount} suspended user account${suspendedUsersCount === 1 ? '' : 's'}`,
        description: 'Suspended accounts are blocked from protected APIs until reactivated.',
        href: '/admin/users',
        cta: 'Manage Users',
      });
    }

    return alerts;
  }, [loading, health, claims, payments, users]);

  const dateStamp = new Date().toISOString().slice(0, 10);

  const exportRevenueReport = () => {
    downloadCsv(
      `capme-revenue-report-${dateStamp}.csv`,
      ['Payment ID', 'Date', 'Event', 'Customer Email', 'Amount', 'Currency', 'Type', 'Status'],
      payments.map((p) => [
        p.id,
        p.createdAt,
        p.eventName ?? '',
        p.userEmail ?? '',
        p.amount.toFixed(2),
        p.currency,
        p.paymentType,
        p.status,
      ])
    );
    toast.success('Revenue report downloaded');
  };

  const exportUserActivityReport = () => {
    downloadCsv(
      `capme-user-activity-${dateStamp}.csv`,
      ['User ID', 'Name', 'Email', 'Role', 'Status', 'Events', 'Photos', 'Revenue (USD)', 'Joined'],
      users.map((u) => [
        u.id,
        u.name,
        u.email,
        u.role,
        u.status,
        u.eventsCount,
        u.photosCount ?? 0,
        (u.revenueGenerated ?? 0).toFixed(2),
        u.joinDate,
      ])
    );
    toast.success('User activity report downloaded');
  };

  const exportEventPerformanceReport = () => {
    downloadCsv(
      `capme-event-performance-${dateStamp}.csv`,
      ['Event ID', 'Name', 'Date', 'Status', 'QR Scans', 'Photos', 'Claims', 'Budget', 'Revenue'],
      events.map((e) => [
        e.id,
        e.name,
        e.date,
        e.status,
        e.qrScans ?? 0,
        e.uploads ?? 0,
        e.claims ?? 0,
        e.budget ?? '',
        (e.revenue ?? 0).toFixed(2),
      ])
    );
    toast.success('Event performance report downloaded');
  };

  const exportClaimsAuditReport = () => {
    downloadCsv(
      `capme-claims-audit-${dateStamp}.csv`,
      ['Claim ID', 'Created At', 'Event', 'User Email', 'Matches', 'Amount', 'Status'],
      claims.map((c) => [
        c.id,
        c.createdAt,
        c.eventName,
        c.userEmail,
        c.matchCount,
        c.amount.toFixed(2),
        c.status,
      ])
    );
    toast.success('Claims audit report downloaded');
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-500';
      case 'completed':
        return 'bg-blue-500';
      case 'processing':
        return 'bg-orange-500';
      default:
        return 'bg-gray-500';
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
        <div>
          <h1 className="text-3xl font-bold">Super Admin Dashboard</h1>
          <p className="text-gray-600 dark:text-gray-300">
            Complete platform overview and system management
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/settings">
            <Button variant="outline">
              <Settings className="w-4 h-4 mr-2" />
              Settings
            </Button>
          </Link>
          <Link href="/admin/users">
            <Button className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white">
              <Users className="w-4 h-4 mr-2" />
              Manage Users
            </Button>
          </Link>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-sm font-medium">Time Range:</span>
        <div className="flex gap-1">
          {ANALYTICS_TIME_RANGES.map((range) => (
            <Button
              key={range.value}
              variant={timeRange === range.value ? 'default' : 'outline'}
              size="sm"
              onClick={() => setTimeRange(range.value)}
            >
              {range.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="relative grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div
          className="absolute -right-32 top-1/2 -translate-y-1/2 w-[420px] h-[420px] bg-blue-500/50 dark:bg-blue-600/45 rounded-full blur-[120px] pointer-events-none z-0"
          aria-hidden
        />
        <div
          className="absolute -right-16 top-1/2 -translate-y-1/2 w-72 h-72 bg-purple-500/45 dark:bg-purple-600/40 rounded-full blur-[100px] pointer-events-none z-0"
          aria-hidden
        />
        {stats.map((stat, index) => (
          <Card
            key={index}
            className="relative overflow-hidden z-10 bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20"
          >
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
                    {stat.title}
                  </p>
                  <p className="text-2xl font-bold">{stat.value}</p>
                  {stat.change && (
                    <p
                      className={`text-sm ${
                        stat.changeType === 'positive'
                          ? 'text-green-600 dark:text-green-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {stat.change} vs previous period
                    </p>
                  )}
                </div>
                <stat.icon className={`w-8 h-8 ${stat.color}`} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="w-5 h-5" />
            System Health
          </CardTitle>
          <CardDescription>Live operational probe from /api/health</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {systemStats.map((stat, index) => (
              <div key={index} className="flex items-center gap-3 p-4 border rounded-lg">
                <div className="w-10 h-10 rounded-lg bg-gradient-to-r from-purple-500 to-cyan-500 flex items-center justify-center shrink-0">
                  <stat.icon className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <p className="font-medium truncate">{stat.value}</p>
                  <p className="text-sm text-gray-500">{stat.label}</p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
          <CardHeader>
            <CardTitle>Platform Overview</CardTitle>
            <CardDescription>Revenue and upload trends across all events</CardDescription>
          </CardHeader>
          <CardContent>
            <OverviewChart
              timeRange={timeRange}
              events={events.map((e) => ({
                date: e.date,
                revenue: e.revenue ?? 0,
                uploads: e.uploads ?? 0,
              }))}
            />
          </CardContent>
        </Card>

        <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
          <CardHeader>
            <CardTitle>Quick Stats</CardTitle>
            <CardDescription>Live platform totals</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {quickStats.map((stat, index) => (
              <div key={index} className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-gradient-to-r from-purple-500 to-cyan-500 flex items-center justify-center">
                  <stat.icon className="w-5 h-5 text-white" />
                </div>
                <div>
                  <p className="font-medium">{stat.value}</p>
                  <p className="text-sm text-gray-500">{stat.label}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="bg-gradient-to-br from-blue-500 to-blue-600 text-white border-0">
          <CardContent className="p-6">
            <Users className="w-12 h-12 mb-4" />
            <h3 className="text-xl font-bold mb-2">User Management</h3>
            <p className="mb-4 opacity-90">
              Manage organizers, view user activity, and handle permissions
            </p>
            <Link href="/admin/users">
              <Button variant="secondary" className="text-blue-600">
                Manage Users
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-purple-500 to-purple-600 text-white border-0">
          <CardContent className="p-6">
            <BarChart3 className="w-12 h-12 mb-4" />
            <h3 className="text-xl font-bold mb-2">Organizers</h3>
            <p className="mb-4 opacity-90">View organizers and their event activity</p>
            <Link href="/admin/organizers">
              <Button variant="secondary" className="text-purple-600">
                View Organizers
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-green-500 to-green-600 text-white border-0">
          <CardContent className="p-6">
            <Settings className="w-12 h-12 mb-4" />
            <h3 className="text-xl font-bold mb-2">Settings</h3>
            <p className="mb-4 opacity-90">Profile and notification preferences</p>
            <Link href="/admin/settings">
              <Button variant="secondary" className="text-green-600">
                Open Settings
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="events" className="space-y-6">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="events">All Events</TabsTrigger>
          <TabsTrigger value="activity">System Activity</TabsTrigger>
          <TabsTrigger value="alerts">System Alerts</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
        </TabsList>

        <TabsContent value="events">
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>All Platform Events</CardTitle>
                <CardDescription>Events across all organizers and their status</CardDescription>
              </div>
              <Link href="/admin/events">
                <Button variant="outline" size="sm">
                  View All Events
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {loading ? (
                  <p className="text-sm text-gray-500 py-4">Loading events…</p>
                ) : recentEventsList.length === 0 ? (
                  <p className="text-sm text-gray-500 py-4">No events yet.</p>
                ) : (
                  recentEventsList.map((event) => (
                    <Link
                      key={event.id}
                      href={`/admin/events/${encodeURIComponent(event.id)}`}
                      className="block"
                    >
                      <div className="flex items-center justify-between p-4 border rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-gradient-to-r from-purple-500 to-cyan-500 flex items-center justify-center">
                            <Calendar className="w-5 h-5 text-white" />
                          </div>
                          <div>
                            <p className="font-medium">{event.name}</p>
                            <p className="text-sm text-gray-500">{event.date}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <p className="text-sm font-medium">{event.uploads ?? 0} photos</p>
                            <Badge
                              variant="secondary"
                              className={`text-white ${getStatusColor(event.status)}`}
                            >
                              {event.status}
                            </Badge>
                          </div>
                        </div>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="activity">
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader>
              <CardTitle>System Activity</CardTitle>
              <CardDescription>Recent platform events, claims, and payments</CardDescription>
            </CardHeader>
            <CardContent>
              <RecentActivity activities={activityItems} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="alerts">
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader>
              <CardTitle>System Alerts</CardTitle>
              <CardDescription>Data-driven operational notifications and warnings</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {systemAlerts.length === 0 ? (
                  <div className="flex items-start gap-3 p-4 border rounded-lg bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800">
                    <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium text-green-800 dark:text-green-200">
                        All systems operational
                      </p>
                      <p className="text-sm text-green-700 dark:text-green-300">
                        No active alerts or operational exceptions detected.
                      </p>
                    </div>
                  </div>
                ) : (
                  systemAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className={`flex items-start justify-between gap-3 p-4 border rounded-lg ${
                        alert.severity === 'warning'
                          ? 'bg-yellow-50 dark:bg-yellow-900/20 border-yellow-200 dark:border-yellow-800'
                          : 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <AlertCircle
                          className={`w-5 h-5 flex-shrink-0 mt-0.5 ${
                            alert.severity === 'warning' ? 'text-yellow-500' : 'text-blue-500'
                          }`}
                        />
                        <div>
                          <p
                            className={`font-medium ${
                              alert.severity === 'warning'
                                ? 'text-yellow-800 dark:text-yellow-200'
                                : 'text-blue-800 dark:text-blue-200'
                            }`}
                          >
                            {alert.title}
                          </p>
                          <p
                            className={`text-sm ${
                              alert.severity === 'warning'
                                ? 'text-yellow-700 dark:text-yellow-300'
                                : 'text-blue-700 dark:text-blue-300'
                            }`}
                          >
                            {alert.description}
                          </p>
                        </div>
                      </div>
                      {alert.href && alert.cta && (
                        <Link href={alert.href} className="shrink-0">
                          <Button variant="outline" size="sm">
                            {alert.cta}
                          </Button>
                        </Link>
                      )}
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="reports">
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader>
              <CardTitle>System Reports</CardTitle>
              <CardDescription>Export live platform datasets as CSV</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 border rounded-lg">
                  <h4 className="font-medium mb-2">Revenue Report</h4>
                  <p className="text-sm text-gray-600 dark:text-gray-300 mb-3">
                    Payment transactions, amounts, and statuses ({payments.length} records)
                  </p>
                  <Button variant="outline" size="sm" onClick={exportRevenueReport} disabled={loading}>
                    <Download className="w-4 h-4 mr-1.5" />
                    Export CSV
                  </Button>
                </div>
                <div className="p-4 border rounded-lg">
                  <h4 className="font-medium mb-2">User Activity Report</h4>
                  <p className="text-sm text-gray-600 dark:text-gray-300 mb-3">
                    Users, roles, events, photos, and revenue totals ({users.length} users)
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportUserActivityReport}
                    disabled={loading}
                  >
                    <Download className="w-4 h-4 mr-1.5" />
                    Export CSV
                  </Button>
                </div>
                <div className="p-4 border rounded-lg">
                  <h4 className="font-medium mb-2">Event & Upload Performance</h4>
                  <p className="text-sm text-gray-600 dark:text-gray-300 mb-3">
                    QR scans, uploads, claims, budgets, and revenue ({events.length} events)
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportEventPerformanceReport}
                    disabled={loading}
                  >
                    <Download className="w-4 h-4 mr-1.5" />
                    Export CSV
                  </Button>
                </div>
                <div className="p-4 border rounded-lg">
                  <h4 className="font-medium mb-2">Claims & Refunds Audit</h4>
                  <p className="text-sm text-gray-600 dark:text-gray-300 mb-3">
                    Photo download claims and fulfillment statuses ({claims.length} claims)
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportClaimsAuditReport}
                    disabled={loading}
                  >
                    <Download className="w-4 h-4 mr-1.5" />
                    Export CSV
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
