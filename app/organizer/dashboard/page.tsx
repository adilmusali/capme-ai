"use client";

import { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Camera,
  DollarSign,
  Calendar,
  TrendingUp,
  Activity,
  Eye,
  Star,
  AlertCircle,
  Plus,
  QrCode,
  BarChart3,
  CreditCard,
} from 'lucide-react';
import Link from 'next/link';
import { useOrganizerModals } from '@/components/organizer-modals-context';
import { OverviewChart } from '@/components/overview-chart';
import { RecentActivity, type ActivityItem } from '@/components/recent-activity';
import type { Event, OrganizerAnalyticsResponse, Payment, Claim } from '@/lib/types';
import {
  ANALYTICS_TIME_RANGES,
  filterByTimeRange,
  formatPeriodDelta,
  type AnalyticsTimeRange,
} from '@/lib/analytics';

function formatRelativeTime(dateStr: string): string {
  const d = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} minute${diffMins !== 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours !== 1 ? 's' : ''} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays !== 1 ? 's' : ''} ago`;
  return d.toLocaleDateString();
}

export default function OrganizerDashboard() {
  const [timeRange, setTimeRange] = useState<AnalyticsTimeRange>('30d');
  const { openCreateEvent, openGenerateQR } = useOrganizerModals();

  const [events, setEvents] = useState<Event[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [analytics, setAnalytics] = useState<OrganizerAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [eventsRes, paymentsRes, claimsRes] = await Promise.all([
          fetch('/api/organizer/events'),
          fetch('/api/organizer/payments'),
          fetch('/api/organizer/claims'),
        ]);
        if (!cancelled) {
          const [eventsData, paymentsData, claimsData] = await Promise.all([
            eventsRes.ok ? eventsRes.json() : [],
            paymentsRes.ok ? paymentsRes.json() : [],
            claimsRes.ok ? claimsRes.json() : [],
          ]);
          setEvents(Array.isArray(eventsData) ? eventsData : []);
          setPayments(Array.isArray(paymentsData) ? paymentsData : []);
          setClaims(Array.isArray(claimsData) ? claimsData : []);
        }
      } catch {
        if (!cancelled) {
          setEvents([]);
          setPayments([]);
          setClaims([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function loadAnalytics() {
      try {
        const res = await fetch(
          `/api/organizer/analytics?range=${encodeURIComponent(timeRange)}`,
          { signal: controller.signal, cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = (await res.json()) as OrganizerAnalyticsResponse;
        if (!controller.signal.aborted) {
          setAnalytics(data);
        }
      } catch {
        // Ignore aborts and keep fallback metrics available on transient failures.
      }
    }
    void loadAnalytics();
    return () => {
      controller.abort();
    };
  }, [timeRange]);

  const succeededPayments = useMemo(() => payments.filter((p) => p.status === 'succeeded'), [payments]);
  const eventWindows = useMemo(
    () => filterByTimeRange(events, (e) => e.date, timeRange),
    [events, timeRange]
  );
  const paymentWindows = useMemo(
    () => filterByTimeRange(succeededPayments, (p) => p.createdAt, timeRange),
    [succeededPayments, timeRange]
  );

  const totalRevenue = useMemo(
    () => paymentWindows.current.reduce((s, p) => s + p.amount, 0),
    [paymentWindows]
  );
  const prevRevenue = useMemo(
    () => paymentWindows.previous.reduce((s, p) => s + p.amount, 0),
    [paymentWindows]
  );
  const totalPhotos = useMemo(
    () => eventWindows.current.reduce((s, e) => s + (e.uploads ?? 0), 0),
    [eventWindows]
  );
  const prevPhotos = useMemo(
    () => eventWindows.previous.reduce((s, e) => s + (e.uploads ?? 0), 0),
    [eventWindows]
  );
  const photoDownloads = paymentWindows.current.length;
  const prevDownloads = paymentWindows.previous.length;
  const activeEvents = useMemo(() => events.filter((e) => e.status === 'active').length, [events]);
  const pendingClaims = useMemo(() => claims.filter((c) => c.status === 'pending').length, [claims]);
  const thisMonthRevenue = useMemo(() => {
    const now = new Date();
    return succeededPayments
      .filter((p) => {
        const t = new Date(p.createdAt);
        return t.getFullYear() === now.getFullYear() && t.getMonth() === now.getMonth();
      })
      .reduce((s, p) => s + p.amount, 0);
  }, [succeededPayments]);
  const totalClaimsForRate = claims.length;
  const approvedOrPaidClaims = claims.filter((c) => c.status === 'approved' || c.status === 'paid').length;
  const successRate =
    totalClaimsForRate > 0 ? Math.round((approvedOrPaidClaims / totalClaimsForRate) * 1000) / 10 : 0;

  const stats = useMemo(() => {
    const showDelta = timeRange !== 'all';
    const eventsDelta = formatPeriodDelta(eventWindows.current.length, eventWindows.previous.length);
    const revDelta = analytics
      ? analytics.summary.revenue.delta
      : formatPeriodDelta(totalRevenue, prevRevenue);
    const photosDelta = analytics
      ? analytics.summary.uploads.delta
      : formatPeriodDelta(totalPhotos, prevPhotos);
    const downloadsDelta = analytics
      ? analytics.summary.paidDownloads.delta
      : formatPeriodDelta(photoDownloads, prevDownloads);

    const displayPhotos = analytics ? analytics.summary.uploads.value : totalPhotos;
    const displayRevenue = analytics ? analytics.summary.revenue.value : totalRevenue;
    const displayDownloads = analytics ? analytics.summary.paidDownloads.value : photoDownloads;

    return [
      {
        title: 'Events in Range',
        value: String(eventWindows.current.length),
        change: showDelta ? eventsDelta.label : '',
        changeType: eventsDelta.changeType,
        icon: Calendar,
        color: 'text-blue-500',
      },
      {
        title: 'Total Photos',
        value: displayPhotos.toLocaleString(),
        change: showDelta ? photosDelta.label : '',
        changeType: photosDelta.changeType,
        icon: Camera,
        color: 'text-purple-500',
      },
      {
        title: 'Revenue Earned',
        value: `$${displayRevenue.toFixed(2)}`,
        change: showDelta ? revDelta.label : '',
        changeType: revDelta.changeType,
        icon: DollarSign,
        color: 'text-green-500',
      },
      {
        title: 'Photo Downloads',
        value: String(displayDownloads),
        change: showDelta ? downloadsDelta.label : '',
        changeType: downloadsDelta.changeType,
        icon: Eye,
        color: 'text-orange-500',
      },
    ];
  }, [
    timeRange,
    analytics,
    eventWindows,
    totalPhotos,
    prevPhotos,
    totalRevenue,
    prevRevenue,
    photoDownloads,
    prevDownloads,
  ]);

  const quickStats = useMemo(
    () => [
      { label: 'Active Events', value: String(activeEvents), icon: Activity },
      { label: 'Pending Claims', value: String(pendingClaims), icon: Eye },
      { label: 'This Month Revenue', value: `$${thisMonthRevenue.toFixed(2)}`, icon: TrendingUp },
      { label: 'Success Rate', value: `${successRate}%`, icon: Star },
    ],
    [activeEvents, pendingClaims, thisMonthRevenue, successRate]
  );

  const chartEvents = useMemo(
    () =>
      events.map((e) => ({
        date: e.date,
        revenue: e.revenue ?? 0,
        uploads: e.uploads ?? 0,
      })),
    [events]
  );

  const recentEvents = useMemo(
    () =>
      events.slice(0, 5).map((event) => ({
        id: event.id,
        name: event.name,
        date: event.date,
        photos: event.uploads ?? 0,
        status: event.status,
        revenue: event.revenue ?? 0,
      })),
    [events]
  );

  const activityItems = useMemo((): ActivityItem[] => {
    const withDate: { date: string; item: ActivityItem }[] = [];
    succeededPayments.slice(0, 10).forEach((p) => {
      withDate.push({
        date: p.createdAt,
        item: {
          id: `payment-${p.id}`,
          type: 'payment',
          message: `Payment received${p.userEmail ? ` from ${p.userEmail}` : ''} — $${p.amount.toFixed(2)}`,
          time: formatRelativeTime(p.createdAt),
          icon: CreditCard,
        },
      });
    });
    events.slice(0, 5).forEach((e) => {
      withDate.push({
        date: e.date,
        item: {
          id: `event-${e.id}`,
          type: 'event',
          message: `Event: ${e.name}`,
          time: formatRelativeTime(e.date),
          icon: Calendar,
        },
      });
    });
    withDate.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return withDate.slice(0, 8).map(({ item }, i) => ({ ...item, id: `activity-${i}-${item.id}` }));
  }, [events, succeededPayments]);

  const getStatusColor = (status: string) => {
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
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <p className="text-gray-500 dark:text-gray-400">Loading dashboard…</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
          <div>
            <h1 className="text-3xl font-bold">Event Organizer Dashboard</h1>
            <p className="text-gray-600 dark:text-gray-300">
              Welcome back! Here&apos;s what&apos;s happening with your events.
            </p>
          </div>
          <Button
            className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white"
            onClick={openCreateEvent}
          >
            <Plus className="w-4 h-4 mr-2" />
            Create Event
          </Button>
        </div>

        {/* Time Range Selector */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">Time Range:</span>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Dashboard time range">
            {ANALYTICS_TIME_RANGES.map((range) => {
              const isActive = timeRange === range.value;
              return (
                <Button
                  key={range.value}
                  type="button"
                  variant={isActive ? "default" : "outline"}
                  size="sm"
                  aria-pressed={isActive}
                  onClick={() => setTimeRange(range.value)}
                >
                  {range.label}
                </Button>
              );
            })}
          </div>
        </div>

        {/* Main Stats */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {stats.map((stat, index) => (
            <Card key={index} className="relative overflow-hidden bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
                      {stat.title}
                    </p>
                    <p className="text-2xl font-bold">{stat.value}</p>
                    {stat.change ? (
                      <p className={`text-sm ${
                        stat.changeType === 'positive'
                          ? 'text-green-600 dark:text-green-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}>
                        {stat.change} from last period
                      </p>
                    ) : null}
                  </div>
                  <stat.icon className={`w-8 h-8 ${stat.color}`} />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Charts and Quick Stats */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Overview Chart */}
          <Card className="lg:col-span-2 bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader>
              <CardTitle>Revenue & Activity Overview</CardTitle>
              <CardDescription>
                Your event performance trends over time
              </CardDescription>
            </CardHeader>
            <CardContent>
              <OverviewChart
                events={chartEvents}
                series={analytics?.timeSeries}
                timeRange={timeRange}
              />
            </CardContent>
          </Card>

          {/* Quick Stats */}
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader>
              <CardTitle>Quick Stats</CardTitle>
              <CardDescription>
                Real-time metrics for your events
              </CardDescription>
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

        {/* Quick Actions */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="bg-gradient-to-br from-purple-500 to-purple-600 text-white border-0">
            <CardContent className="p-6">
              <Plus className="w-12 h-12 mb-4" />
              <h3 className="text-xl font-bold mb-2">Create New Event</h3>
              <p className="mb-4 opacity-90">
                Set up a new event and start collecting photos
              </p>
              <Button variant="secondary" className="text-purple-600" onClick={openCreateEvent}>
                Get Started
              </Button>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-cyan-500 to-cyan-600 text-white border-0">
            <CardContent className="p-6">
              <QrCode className="w-12 h-12 mb-4" />
              <h3 className="text-xl font-bold mb-2">Generate QR Codes</h3>
              <p className="mb-4 opacity-90">
                Create QR codes for easy photo uploads
              </p>
              <Button variant="secondary" className="text-cyan-600" onClick={openGenerateQR}>
                Generate
              </Button>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-green-500 to-green-600 text-white border-0">
            <CardContent className="p-6">
              <BarChart3 className="w-12 h-12 mb-4" />
              <h3 className="text-xl font-bold mb-2">View Analytics</h3>
              <p className="mb-4 opacity-90">
                Detailed insights about your events
              </p>
              <Link href="/organizer/analytics">
                <Button variant="secondary" className="text-green-600">
                  View Reports
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>

        {/* Content Tabs */}
        <Tabs defaultValue="events" className="space-y-6">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="events">My Events</TabsTrigger>
            <TabsTrigger value="activity">Recent Activity</TabsTrigger>
            <TabsTrigger value="alerts">Notifications</TabsTrigger>
          </TabsList>

          <TabsContent value="events">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>My Events</CardTitle>
                  <CardDescription>
                    Your recent events and their performance
                  </CardDescription>
                </div>
                <Link href="/organizer/events">
                  <Button variant="outline" size="sm">
                    View All Events
                  </Button>
                </Link>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {recentEvents.map((event) => (
                    <div key={event.id} className="flex items-center justify-between p-4 border rounded-lg">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-gradient-to-r from-purple-500 to-cyan-500 flex items-center justify-center">
                          <Calendar className="w-5 h-5 text-white" />
                        </div>
                        <div>
                          <p className="font-medium">{event.name}</p>
                          <p className="text-sm text-gray-500">{event.date}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <p className="text-sm font-medium">{event.photos} photos</p>
                          <p className="text-sm text-green-600">${event.revenue}</p>
                        </div>
                        <Badge 
                          variant="secondary" 
                          className={`text-white ${getStatusColor(event.status)}`}
                        >
                          {event.status}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="activity">
            <Card>
              <CardHeader>
                <CardTitle>Recent Activity</CardTitle>
                <CardDescription>
                  Latest activity across your events
                </CardDescription>
              </CardHeader>
              <CardContent>
                <RecentActivity activities={activityItems} />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="alerts">
            <Card>
              <CardHeader>
                <CardTitle>Notifications</CardTitle>
                <CardDescription>
                  Important updates and alerts for your events
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {pendingClaims > 0 && (
                    <div className="flex items-start gap-3 p-4 border rounded-lg bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800">
                      <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium text-amber-800 dark:text-amber-200">
                          Pending claims
                        </p>
                        <p className="text-sm text-amber-700 dark:text-amber-300">
                          You have {pendingClaims} claim{pendingClaims !== 1 ? 's' : ''} awaiting review.
                        </p>
                        <Link href="/organizer/claims">
                          <Button variant="outline" size="sm" className="mt-2">
                            Review claims
                          </Button>
                        </Link>
                      </div>
                    </div>
                  )}
                  {succeededPayments.slice(0, 3).map((p) => (
                    <div key={p.id} className="flex items-start gap-3 p-4 border rounded-lg bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800">
                      <AlertCircle className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium text-blue-800 dark:text-blue-200">
                          Payment received
                        </p>
                        <p className="text-sm text-blue-700 dark:text-blue-300">
                          ${p.amount.toFixed(2)}{p.userEmail ? ` from ${p.userEmail}` : ''}
                          {p.eventName ? ` — ${p.eventName}` : ''}
                        </p>
                        <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
                          {formatRelativeTime(p.createdAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                  {pendingClaims === 0 && succeededPayments.length === 0 && (
                    <p className="text-sm text-gray-500 dark:text-gray-400 py-4">
                      No notifications right now.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
  );
}