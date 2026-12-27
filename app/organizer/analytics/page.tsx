"use client";

import { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  DollarSign,
  Camera,
  Eye,
  TrendingUp,
  Download,
  QrCode,
  ArrowRight,
} from 'lucide-react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { toast } from 'sonner';
import type { Event, Payment, Claim } from '@/lib/types';
import {
  ANALYTICS_TIME_RANGES,
  buildOrganizerAnalyticsCsv,
  buildTimeSeriesChartData,
  filterByTimeRange,
  formatPeriodDelta,
  getTimeRangeDescription,
  type AnalyticsTimeRange,
} from '@/lib/analytics';

const BAR_COLORS = ['#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444'];

const TOOLTIP_STYLE = {
  backgroundColor: 'hsl(var(--popover))',
  color: 'hsl(var(--popover-foreground))',
  border: '1px solid hsl(var(--border))',
  borderRadius: '8px',
  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.15)',
};

export default function OrganizerAnalyticsPage() {
  const [timeRange, setTimeRange] = useState<AnalyticsTimeRange>('30d');
  const [events, setEvents] = useState<Event[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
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
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const eventWindows = useMemo(
    () => filterByTimeRange(events, (e) => e.date, timeRange),
    [events, timeRange]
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
  const claimWindows = useMemo(
    () => filterByTimeRange(claims, (c) => c.createdAt, timeRange),
    [claims, timeRange]
  );

  const rangedEvents = eventWindows.current;
  const totalRevenue = useMemo(
    () => paymentWindows.current.reduce((s, p) => s + p.amount, 0),
    [paymentWindows]
  );
  const prevRevenue = useMemo(
    () => paymentWindows.previous.reduce((s, p) => s + p.amount, 0),
    [paymentWindows]
  );

  const totalPhotos = useMemo(
    () => rangedEvents.reduce((s, e) => s + (e.uploads ?? 0), 0),
    [rangedEvents]
  );
  const prevPhotos = useMemo(
    () => eventWindows.previous.reduce((s, e) => s + (e.uploads ?? 0), 0),
    [eventWindows]
  );

  const totalQrScans = useMemo(
    () => rangedEvents.reduce((s, e) => s + (e.qrScans ?? 0), 0),
    [rangedEvents]
  );
  const claimsCount = claimWindows.current.length;
  const prevClaimsCount = claimWindows.previous.length;
  const downloadsCount = paymentWindows.current.length;
  const prevDownloadsCount = paymentWindows.previous.length;

  const summaryStats = useMemo(() => {
    const revDelta = formatPeriodDelta(totalRevenue, prevRevenue);
    const photoDelta = formatPeriodDelta(totalPhotos, prevPhotos);
    const claimDelta = formatPeriodDelta(claimsCount, prevClaimsCount);
    const downloadDelta = formatPeriodDelta(downloadsCount, prevDownloadsCount);

    return [
      {
        title: 'Revenue',
        value: `$${totalRevenue.toFixed(2)}`,
        change: revDelta.label,
        changeType: revDelta.changeType,
        icon: DollarSign,
        color: 'text-green-500',
      },
      {
        title: 'Photos Uploaded',
        value: totalPhotos.toLocaleString(),
        change: photoDelta.label,
        changeType: photoDelta.changeType,
        icon: Camera,
        color: 'text-purple-500',
      },
      {
        title: 'Photo Claims',
        value: String(claimsCount),
        change: claimDelta.label,
        changeType: claimDelta.changeType,
        icon: Eye,
        color: 'text-cyan-500',
      },
      {
        title: 'Paid Downloads',
        value: String(downloadsCount),
        change: downloadDelta.label,
        changeType: downloadDelta.changeType,
        icon: TrendingUp,
        color: 'text-orange-500',
      },
    ];
  }, [
    totalRevenue,
    prevRevenue,
    totalPhotos,
    prevPhotos,
    claimsCount,
    prevClaimsCount,
    downloadsCount,
    prevDownloadsCount,
  ]);

  const funnelStages = useMemo(() => {
    const uploadRate =
      totalQrScans > 0 ? `${Math.round((totalPhotos / totalQrScans) * 100)}% of scans` : '—';
    const claimRate =
      totalPhotos > 0 ? `${Math.round((claimsCount / totalPhotos) * 100)}% of uploads` : '—';
    const paidRate =
      claimsCount > 0 ? `${Math.round((downloadsCount / claimsCount) * 100)}% of claims` : '—';

    return [
      { label: 'QR Scans', value: totalQrScans, subtext: 'Link visits', icon: QrCode },
      { label: 'Photo Uploads', value: totalPhotos, subtext: uploadRate, icon: Camera },
      { label: 'Photo Claims', value: claimsCount, subtext: claimRate, icon: Eye },
      { label: 'Paid Downloads', value: downloadsCount, subtext: paidRate, icon: DollarSign },
    ];
  }, [totalQrScans, totalPhotos, claimsCount, downloadsCount]);

  const revenueUploadsData = useMemo(
    () =>
      buildTimeSeriesChartData(
        events.map((e) => ({ date: e.date, revenue: e.revenue ?? 0, uploads: e.uploads ?? 0 })),
        timeRange
      ),
    [events, timeRange]
  );

  const photosByEventData = useMemo(() => {
    const sorted = [...rangedEvents].sort((a, b) => (b.uploads ?? 0) - (a.uploads ?? 0)).slice(0, 8);
    return sorted.map((e, i) => ({
      name: e.name.length > 24 ? e.name.slice(0, 21) + '…' : e.name,
      photos: e.uploads ?? 0,
      fill: BAR_COLORS[i % BAR_COLORS.length],
    }));
  }, [rangedEvents]);

  const eventPerformanceRows = useMemo(
    () =>
      [...rangedEvents]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .map((e) => ({
          id: e.id,
          name: e.name,
          date: e.date,
          qrScans: e.qrScans ?? 0,
          photos: e.uploads ?? 0,
          claims: e.claims ?? 0,
          revenue: e.revenue ?? 0,
        })),
    [rangedEvents]
  );

  const handleExportReport = () => {
    if (eventPerformanceRows.length === 0) {
      toast.info('No events in this time range to export');
      return;
    }
    const csv = buildOrganizerAnalyticsCsv(eventPerformanceRows, timeRange);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `capme-analytics-${timeRange}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Analytics report exported');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <p className="text-gray-500 dark:text-gray-400">Loading analytics…</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
        <div>
          <h1 className="text-3xl font-bold">Analytics</h1>
          <p className="text-gray-600 dark:text-gray-300">
            Insights and conversion funnel for your events ({getTimeRangeDescription(timeRange)})
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="border-gray-300 dark:border-gray-600"
          onClick={handleExportReport}
        >
          <Download className="w-4 h-4 mr-2" />
          Export report
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-sm font-medium">Time range</span>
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

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {summaryStats.map((stat, index) => (
          <Card
            key={index}
            className="relative overflow-hidden bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20"
          >
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
                    {stat.title}
                  </p>
                  <p className="text-2xl font-bold">{stat.value}</p>
                  {stat.change ? (
                    <p
                      className={`text-sm ${
                        stat.changeType === 'positive'
                          ? 'text-green-600 dark:text-green-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {stat.change} vs previous period
                    </p>
                  ) : null}
                </div>
                <stat.icon className={`w-8 h-8 ${stat.color}`} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Conversion Funnel */}
      <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
        <CardHeader>
          <CardTitle>Conversion Funnel</CardTitle>
          <CardDescription>
            Guest journey from QR scan to paid photo download ({getTimeRangeDescription(timeRange)})
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {funnelStages.map((stage, idx) => (
              <div key={stage.label} className="relative flex items-center gap-3">
                <div className="flex-1 rounded-lg border border-gray-200/80 dark:border-white/10 p-4 bg-background/60">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-muted-foreground">{stage.label}</span>
                    <stage.icon className="w-4 h-4 text-purple-500" />
                  </div>
                  <p className="text-2xl font-bold">{stage.value.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground mt-1">{stage.subtext}</p>
                </div>
                {idx < funnelStages.length - 1 && (
                  <ArrowRight className="hidden lg:block w-4 h-4 text-muted-foreground shrink-0" />
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
          <CardHeader>
            <CardTitle>Revenue & uploads over time</CardTitle>
            <CardDescription>
              Event revenue and photo uploads ({getTimeRangeDescription(timeRange)})
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={revenueUploadsData}>
                  <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                  <XAxis dataKey="name" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue ($)"
                    stroke="#8b5cf6"
                    strokeWidth={2}
                    dot={{ fill: '#8b5cf6', strokeWidth: 2 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="uploads"
                    name="Uploads"
                    stroke="#06b6d4"
                    strokeWidth={2}
                    dot={{ fill: '#06b6d4', strokeWidth: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
          <CardHeader>
            <CardTitle>Photos by event</CardTitle>
            <CardDescription>Top events by photo count ({getTimeRangeDescription(timeRange)})</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-80">
              {photosByEventData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={photosByEventData}
                    layout="vertical"
                    margin={{ left: 80, right: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                    <XAxis type="number" className="text-xs" />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={75}
                      className="text-xs"
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="photos" name="Photos" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-gray-500 dark:text-gray-400 text-sm">
                  No event data in this time range
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
        <CardHeader>
          <CardTitle>Event performance</CardTitle>
          <CardDescription>Key metrics per event ({getTimeRangeDescription(timeRange)})</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            {eventPerformanceRows.length > 0 ? (
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b text-left text-gray-600 dark:text-gray-400">
                    <th className="pb-3 font-medium">Event</th>
                    <th className="pb-3 font-medium">Date</th>
                    <th className="pb-3 font-medium text-right">QR Scans</th>
                    <th className="pb-3 font-medium text-right">Photos</th>
                    <th className="pb-3 font-medium text-right">Claims</th>
                    <th className="pb-3 font-medium text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {eventPerformanceRows.map((evt) => (
                    <tr key={evt.id} className="border-b last:border-0">
                      <td className="py-3 font-medium">{evt.name}</td>
                      <td className="py-3 text-gray-500">{evt.date}</td>
                      <td className="py-3 text-right">{evt.qrScans}</td>
                      <td className="py-3 text-right">{evt.photos}</td>
                      <td className="py-3 text-right">{evt.claims}</td>
                      <td className="py-3 text-right text-green-600 dark:text-green-400 font-medium">
                        ${evt.revenue.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-gray-500 dark:text-gray-400 py-6">
                No events in this time range
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
