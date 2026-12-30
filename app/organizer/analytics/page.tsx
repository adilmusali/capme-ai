"use client";

import { useState, useEffect, useMemo, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertCircle,
  DollarSign,
  Camera,
  Eye,
  TrendingUp,
  Download,
  QrCode,
  ArrowRight,
  Loader2,
  RefreshCw,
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
import type { OrganizerAnalyticsResponse } from '@/lib/types';
import {
  ANALYTICS_TIME_RANGES,
  buildOrganizerAnalyticsCsv,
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

function toFileSlug(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'event';
}

export default function OrganizerAnalyticsPage() {
  const [timeRange, setTimeRange] = useState<AnalyticsTimeRange>('30d');
  const [selectedEventId, setSelectedEventId] = useState<string>('all');
  const [analytics, setAnalytics] = useState<OrganizerAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const isInitial = !hasLoadedRef.current;

    async function load() {
      if (isInitial) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setError(null);

      const params = new URLSearchParams({ range: timeRange });
      if (selectedEventId !== 'all') {
        params.set('eventId', selectedEventId);
      }

      try {
        const res = await fetch(`/api/organizer/analytics?${params.toString()}`, {
          signal: controller.signal,
          cache: 'no-store',
        });

        if (!res.ok) {
          let message = 'Failed to load analytics data.';
          try {
            const body = (await res.json()) as { error?: string };
            if (typeof body?.error === 'string' && body.error.trim().length > 0) {
              message = body.error;
            }
          } catch {
            // Keep default message when response body is not JSON.
          }
          throw new Error(message);
        }

        const data = (await res.json()) as OrganizerAnalyticsResponse;
        if (!controller.signal.aborted) {
          hasLoadedRef.current = true;
          setAnalytics(data);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load analytics data.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [timeRange, selectedEventId, reloadKey]);

  const eventsList = useMemo(() => analytics?.events ?? [], [analytics]);
  const selectedEventName = useMemo(() => {
    if (selectedEventId === 'all') return null;
    return eventsList.find((e) => e.id === selectedEventId)?.name ?? null;
  }, [eventsList, selectedEventId]);

  const summaryStats = useMemo(() => {
    if (!analytics) return [];
    const { summary } = analytics;
    const showDelta = timeRange !== 'all';

    return [
      {
        title: 'Revenue',
        value: `$${summary.revenue.value.toFixed(2)}`,
        change: showDelta ? summary.revenue.delta.label : '',
        changeType: summary.revenue.delta.changeType,
        icon: DollarSign,
        color: 'text-green-500',
      },
      {
        title: 'QR Scans',
        value: summary.qrScans.value.toLocaleString(),
        change: showDelta ? summary.qrScans.delta.label : '',
        changeType: summary.qrScans.delta.changeType,
        icon: QrCode,
        color: 'text-cyan-500',
      },
      {
        title: 'Photos Uploaded',
        value: summary.uploads.value.toLocaleString(),
        change: showDelta ? summary.uploads.delta.label : '',
        changeType: summary.uploads.delta.changeType,
        icon: Camera,
        color: 'text-purple-500',
      },
      {
        title: 'Paid Downloads',
        value: summary.paidDownloads.value.toLocaleString(),
        change: showDelta ? summary.paidDownloads.delta.label : '',
        changeType: summary.paidDownloads.delta.changeType,
        icon: TrendingUp,
        color: 'text-orange-500',
      },
    ];
  }, [analytics, timeRange]);

  const funnelStages = useMemo(() => {
    if (!analytics) return [];
    const { funnel } = analytics;
    return [
      {
        label: 'QR Scans',
        value: funnel.qrScans,
        subtext: 'Link visits',
        icon: QrCode,
      },
      {
        label: 'Photo Uploads',
        value: funnel.uploads,
        subtext: funnel.uploadsSubtext,
        icon: Camera,
      },
      {
        label: 'Photo Claims',
        value: funnel.claims,
        subtext: funnel.claimsSubtext,
        icon: Eye,
      },
      {
        label: 'Paid Downloads',
        value: funnel.paidDownloads,
        subtext: funnel.paidSubtext,
        icon: DollarSign,
      },
    ];
  }, [analytics]);

  const timeSeriesData = useMemo(() => analytics?.timeSeries ?? [], [analytics]);
  const eventPerformanceRows = useMemo(() => analytics?.eventPerformance ?? [], [analytics]);

  const photosByEventData = useMemo(() => {
    const sorted = [...eventPerformanceRows]
      .sort((a, b) => b.photos - a.photos)
      .slice(0, 8);
    return sorted.map((e, i) => ({
      name: e.name.length > 24 ? `${e.name.slice(0, 21)}…` : e.name,
      photos: e.photos,
      fill: BAR_COLORS[i % BAR_COLORS.length],
    }));
  }, [eventPerformanceRows]);

  const handleRetry = () => {
    setReloadKey((k) => k + 1);
  };

  const handleExportReport = () => {
    if (!analytics || eventPerformanceRows.length === 0) {
      toast.info('No events in this time range to export');
      return;
    }

    const csv = buildOrganizerAnalyticsCsv(
      eventPerformanceRows.map((row) => ({
        name: row.name,
        date: row.date,
        status: row.status,
        qrScans: row.qrScans,
        photos: row.photos,
        claims: row.claims,
        paidDownloads: row.paidDownloads,
        claimConversionPct: row.claimConversionPct,
        revenue: row.revenue,
      })),
      timeRange
    );

    const eventSlug = selectedEventName ? toFileSlug(selectedEventName) : 'all-events';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `capme-analytics-${eventSlug}-${timeRange}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Analytics report exported');
  };

  if (loading && !analytics) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[40vh] gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-purple-500" />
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
            Insights and conversion funnel for {selectedEventName ?? 'your events'} (
            {getTimeRangeDescription(timeRange)})
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="border-gray-300 dark:border-gray-600"
          onClick={handleExportReport}
          disabled={!analytics || eventPerformanceRows.length === 0 || refreshing}
        >
          <Download className="w-4 h-4 mr-2" />
          Export report
        </Button>
      </div>

      {/* Filter Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">Time range</span>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Analytics time range">
            {ANALYTICS_TIME_RANGES.map((range) => {
              const isActive = timeRange === range.value;
              return (
                <Button
                  key={range.value}
                  type="button"
                  variant={isActive ? 'default' : 'outline'}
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

        <div className="flex flex-wrap items-center gap-3">
          {refreshing && (
            <span
              className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"
              aria-live="polite"
            >
              <Loader2 className="w-4 h-4 animate-spin" />
              Refreshing…
            </span>
          )}
          <div className="flex items-center gap-2">
            <Label htmlFor="analytics-event-filter" className="text-sm font-medium whitespace-nowrap">
              Event
            </Label>
            <Select value={selectedEventId} onValueChange={setSelectedEventId}>
              <SelectTrigger id="analytics-event-filter" className="w-[220px] h-9">
                <SelectValue placeholder="All events" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All events</SelectItem>
                {eventsList.map((evt) => (
                  <SelectItem key={evt.id} value={evt.id}>
                    {evt.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load analytics</AlertTitle>
          <AlertDescription className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-1">
            <span>{error}</span>
            <div className="flex items-center gap-2 shrink-0">
              {selectedEventId !== 'all' && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedEventId('all')}
                >
                  View all events
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={handleRetry}>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                Retry
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {analytics && (
        <div className={refreshing ? 'space-y-8 opacity-80 transition-opacity' : 'space-y-8'}>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {summaryStats.map((stat) => (
              <Card
                key={stat.title}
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
                Guest journey from QR scan to paid photo download (
                {getTimeRangeDescription(timeRange)})
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {funnelStages.map((stage, idx) => (
                  <div key={stage.label} className="relative flex items-center gap-3">
                    <div className="flex-1 rounded-lg border border-gray-200/80 dark:border-white/10 p-4 bg-background/60">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium text-muted-foreground">
                          {stage.label}
                        </span>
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
                    <LineChart data={timeSeriesData}>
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
                <CardDescription>
                  Top events by photo count ({getTimeRangeDescription(timeRange)})
                </CardDescription>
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
              <CardDescription>
                Key metrics per event ({getTimeRangeDescription(timeRange)})
              </CardDescription>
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
      )}
    </div>
  );
}
