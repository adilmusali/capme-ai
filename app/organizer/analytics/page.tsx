"use client";

import { useState, useEffect, useMemo, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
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
  ArrowDown,
  ArrowRight,
  Camera,
  Download,
  DollarSign,
  Eye,
  Loader2,
  QrCode,
  RefreshCw,
  TrendingUp,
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
  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.2)',
};

const TOOLTIP_LABEL_STYLE = {
  color: 'hsl(var(--popover-foreground))',
  fontWeight: 600,
  marginBottom: '4px',
};

const TOOLTIP_ITEM_STYLE = {
  color: 'hsl(var(--popover-foreground))',
};

const AXIS_TICK_STYLE = {
  fill: 'hsl(var(--muted-foreground))',
  fontSize: 12,
};

const AXIS_LINE_STYLE = {
  stroke: 'hsl(var(--border))',
};

function formatRate(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(1)}%`;
}

function getStatusBadgeClass(status: 'active' | 'completed' | 'draft'): string {
  switch (status) {
    case 'active':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'completed':
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';
    case 'draft':
      return 'bg-muted text-muted-foreground border-border';
  }
}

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
    const { funnel, hasScanSourceBreakdown } = analytics;
    const scanSubtext =
      funnel.qrScans === 0
        ? 'No QR scans yet'
        : hasScanSourceBreakdown
          ? `${funnel.uploadQrScans.toLocaleString()} upload · ${funnel.findPhotosQrScans.toLocaleString()} photo search`
          : 'Link visits';

    return [
      {
        label: 'QR Scans',
        value: funnel.qrScans,
        subtext: scanSubtext,
        progress: funnel.qrScans > 0 ? 100 : 0,
        icon: QrCode,
        iconClass: 'text-cyan-500',
        barClass: '[&>div]:bg-cyan-500',
      },
      {
        label: 'Photo Uploads',
        value: funnel.uploads,
        subtext: funnel.uploadsSubtext,
        progress: funnel.uploadsProgressPct,
        icon: Camera,
        iconClass: 'text-purple-500',
        barClass: '[&>div]:bg-purple-500',
      },
      {
        label: 'Photo Claims',
        value: funnel.claims,
        subtext: funnel.claimsSubtext,
        progress: funnel.claimsProgressPct,
        icon: Eye,
        iconClass: 'text-indigo-500',
        barClass: '[&>div]:bg-indigo-500',
      },
      {
        label: 'Paid Downloads',
        value: funnel.paidDownloads,
        subtext: funnel.paidSubtext,
        progress: funnel.paidProgressPct,
        icon: DollarSign,
        iconClass: 'text-emerald-500',
        barClass: '[&>div]:bg-emerald-500',
      },
    ];
  }, [analytics]);

  const timeSeriesData = useMemo(() => analytics?.timeSeries ?? [], [analytics]);
  const hasTimeSeriesActivity = useMemo(
    () =>
      timeSeriesData.some(
        (point) =>
          point.revenue > 0 ||
          point.uploads > 0 ||
          point.qrScans > 0 ||
          point.claims > 0 ||
          point.paidDownloads > 0
      ),
    [timeSeriesData]
  );
  const eventPerformanceRows = useMemo(() => analytics?.eventPerformance ?? [], [analytics]);

  const photosByEventData = useMemo(() => {
    const sorted = [...eventPerformanceRows]
      .filter((e) => e.photos > 0)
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
                  <div
                    key={stage.label}
                    className="relative flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
                  >
                    <div className="flex-1 rounded-lg border border-gray-200/80 dark:border-white/10 p-4 bg-background/60">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium text-muted-foreground">
                          {stage.label}
                        </span>
                        <stage.icon className={`w-4 h-4 ${stage.iconClass}`} />
                      </div>
                      <p className="text-2xl font-bold">{stage.value.toLocaleString()}</p>
                      <Progress
                        value={stage.progress}
                        aria-label={`${stage.label} funnel progress`}
                        className={`h-2 mt-3 bg-muted ${stage.barClass}`}
                      />
                      <p className="text-xs text-muted-foreground mt-2">{stage.subtext}</p>
                    </div>
                    {idx < funnelStages.length - 1 && (
                      <>
                        <ArrowRight
                          className="hidden lg:block w-4 h-4 text-muted-foreground shrink-0"
                          aria-hidden="true"
                        />
                        <ArrowDown
                          className="self-center sm:hidden w-4 h-4 text-muted-foreground shrink-0"
                          aria-hidden="true"
                        />
                      </>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-4 mt-5 border-t border-border/60">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-3 py-1 text-xs">
                  <span className="text-muted-foreground">Scan → Claim:</span>
                  <span className="font-semibold">
                    {formatRate(analytics.funnel.scanToClaimPct)}
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-3 py-1 text-xs">
                  <span className="text-muted-foreground">Claim → Paid:</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatRate(analytics.funnel.claimToPaidPct)}
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-3 py-1 text-xs">
                  <span className="text-muted-foreground">End-to-End Scan → Paid:</span>
                  <span className="font-semibold">
                    {formatRate(analytics.funnel.scanToPaidPct)}
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-3 py-1 text-xs">
                  <span className="text-muted-foreground">Avg. Order Value:</span>
                  <span className="font-semibold">
                    {analytics.funnel.paidDownloads > 0
                      ? `$${analytics.funnel.averageOrderValue.toFixed(2)}`
                      : '—'}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
              <CardHeader>
                <CardTitle>Revenue & activity over time</CardTitle>
                <CardDescription>
                  Activity recorded by actual scan, upload, claim, and payment timestamps (
                  {getTimeRangeDescription(timeRange)})
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                  {hasTimeSeriesActivity ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={timeSeriesData}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="hsl(var(--border))"
                          opacity={0.5}
                        />
                        <XAxis
                          dataKey="name"
                          tick={AXIS_TICK_STYLE}
                          axisLine={AXIS_LINE_STYLE}
                          tickLine={AXIS_LINE_STYLE}
                        />
                        <YAxis
                          tick={AXIS_TICK_STYLE}
                          axisLine={AXIS_LINE_STYLE}
                          tickLine={AXIS_LINE_STYLE}
                        />
                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          labelStyle={TOOLTIP_LABEL_STYLE}
                          itemStyle={TOOLTIP_ITEM_STYLE}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Line
                          type="monotone"
                          dataKey="revenue"
                          name="Revenue ($)"
                          stroke="#8b5cf6"
                          strokeWidth={2}
                          dot={{ fill: '#8b5cf6', r: 3 }}
                          activeDot={{ r: 5 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="uploads"
                          name="Uploads"
                          stroke="#06b6d4"
                          strokeWidth={2}
                          dot={{ fill: '#06b6d4', r: 3 }}
                          activeDot={{ r: 5 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="qrScans"
                          name="QR Scans"
                          stroke="#f59e0b"
                          strokeWidth={2}
                          dot={{ fill: '#f59e0b', r: 3 }}
                          activeDot={{ r: 5 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="claims"
                          name="Claims"
                          stroke="#10b981"
                          strokeWidth={2}
                          dot={{ fill: '#10b981', r: 3 }}
                          activeDot={{ r: 5 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
                      No activity recorded in this time range
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
              <CardHeader>
                <CardTitle>Photos by event</CardTitle>
                <CardDescription>
                  Top events by photo uploads ({getTimeRangeDescription(timeRange)})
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
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="hsl(var(--border))"
                          opacity={0.5}
                        />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          tick={AXIS_TICK_STYLE}
                          axisLine={AXIS_LINE_STYLE}
                          tickLine={AXIS_LINE_STYLE}
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={75}
                          tick={{ ...AXIS_TICK_STYLE, fontSize: 11 }}
                          axisLine={AXIS_LINE_STYLE}
                          tickLine={AXIS_LINE_STYLE}
                        />
                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          labelStyle={TOOLTIP_LABEL_STYLE}
                          itemStyle={TOOLTIP_ITEM_STYLE}
                        />
                        <Bar dataKey="photos" name="Photos" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
                      No photo uploads in this time range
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
                Per-event funnel metrics and revenue ({getTimeRangeDescription(timeRange)})
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                {eventPerformanceRows.length > 0 ? (
                  <table className="w-full min-w-[780px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-muted-foreground">
                        <th className="pb-3 pr-4 font-medium">Event</th>
                        <th className="pb-3 pr-4 font-medium">Date</th>
                        <th className="pb-3 pr-4 font-medium">Status</th>
                        <th className="pb-3 px-2 font-medium text-right">QR Scans</th>
                        <th className="pb-3 px-2 font-medium text-right">Photos</th>
                        <th className="pb-3 px-2 font-medium text-right">Claims</th>
                        <th className="pb-3 px-2 font-medium text-right">Paid</th>
                        <th className="pb-3 px-2 font-medium text-right">Conversion</th>
                        <th className="pb-3 pl-2 font-medium text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {eventPerformanceRows.map((evt) => (
                        <tr key={evt.id} className="border-b border-border/60 last:border-0">
                          <td className="py-3 pr-4 font-medium">{evt.name}</td>
                          <td className="py-3 pr-4 text-muted-foreground whitespace-nowrap">
                            {evt.date}
                          </td>
                          <td className="py-3 pr-4">
                            <Badge
                              variant="outline"
                              className={`capitalize ${getStatusBadgeClass(evt.status)}`}
                            >
                              {evt.status}
                            </Badge>
                          </td>
                          <td className="py-3 px-2 text-right">{evt.qrScans.toLocaleString()}</td>
                          <td className="py-3 px-2 text-right">{evt.photos.toLocaleString()}</td>
                          <td className="py-3 px-2 text-right">{evt.claims.toLocaleString()}</td>
                          <td className="py-3 px-2 text-right">
                            {evt.paidDownloads.toLocaleString()}
                          </td>
                          <td className="py-3 px-2 text-right">
                            {formatRate(evt.claimConversionPct)}
                          </td>
                          <td className="py-3 pl-2 text-right text-emerald-600 dark:text-emerald-400 font-medium whitespace-nowrap">
                            ${evt.revenue.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="text-sm text-muted-foreground py-6">
                    No events with activity in this time range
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
