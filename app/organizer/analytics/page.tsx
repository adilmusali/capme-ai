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
import { OrganizerLayout } from '@/components/organizer-layout';
import type { Event } from '@/lib/types';
import type { Payment } from '@/lib/types';
import type { Claim } from '@/lib/types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const BAR_COLORS = ['#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444'];

function buildMonthlyChartData(events: Event[]) {
  const byMonth: Record<string, { revenue: number; uploads: number }> = {};
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    byMonth[key] = { revenue: 0, uploads: 0 };
  }
  for (const e of events) {
    const dt = e.date ? new Date(e.date) : new Date();
    const key = `${dt.getFullYear()}-${dt.getMonth()}`;
    if (byMonth[key]) {
      byMonth[key].revenue += e.revenue ?? 0;
      byMonth[key].uploads += e.uploads ?? 0;
    }
  }
  const keys = Object.keys(byMonth).sort();
  return keys.map((k) => {
    const [, month] = k.split('-').map(Number);
    return {
      name: MONTHS[month],
      revenue: Math.round(byMonth[k].revenue),
      uploads: byMonth[k].uploads,
    };
  });
}

export default function OrganizerAnalyticsPage() {
  const [timeRange, setTimeRange] = useState('30d');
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
    load();
    return () => { cancelled = true; };
  }, []);

  const totalRevenue = useMemo(() => events.reduce((s, e) => s + (e.revenue ?? 0), 0), [events]);
  const totalPhotos = useMemo(() => events.reduce((s, e) => s + (e.uploads ?? 0), 0), [events]);
  const succeededPayments = useMemo(() => payments.filter((p) => p.status === 'succeeded'), [payments]);
  const downloadsCount = succeededPayments.length;

  const summaryStats = useMemo(
    () => [
      {
        title: 'Total Revenue',
        value: `$${totalRevenue.toFixed(2)}`,
        change: '',
        changeType: 'positive' as const,
        icon: DollarSign,
        color: 'text-green-500',
      },
      {
        title: 'Total Photos',
        value: totalPhotos.toLocaleString(),
        change: '',
        changeType: 'positive' as const,
        icon: Camera,
        color: 'text-purple-500',
      },
      {
        title: 'Photo Claims',
        value: String(claims.length),
        change: '',
        changeType: 'positive' as const,
        icon: Eye,
        color: 'text-cyan-500',
      },
      {
        title: 'Downloads',
        value: String(downloadsCount),
        change: '',
        changeType: 'positive' as const,
        icon: TrendingUp,
        color: 'text-orange-500',
      },
    ],
    [totalRevenue, totalPhotos, claims.length, downloadsCount]
  );

  const revenueUploadsData = useMemo(() => buildMonthlyChartData(events), [events]);

  const photosByEventData = useMemo(() => {
    const sorted = [...events].sort((a, b) => (b.uploads ?? 0) - (a.uploads ?? 0)).slice(0, 8);
    return sorted.map((e, i) => ({
      name: e.name.length > 24 ? e.name.slice(0, 21) + '…' : e.name,
      photos: e.uploads ?? 0,
      fill: BAR_COLORS[i % BAR_COLORS.length],
    }));
  }, [events]);

  const eventPerformanceRows = useMemo(
    () =>
      [...events].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map((e) => ({
        id: e.id,
        name: e.name,
        date: e.date,
        photos: e.uploads ?? 0,
        claims: e.claims ?? 0,
        revenue: e.revenue ?? 0,
      })),
    [events]
  );

  if (loading) {
    return (
      <OrganizerLayout>
        <div className="flex items-center justify-center min-h-[40vh]">
          <p className="text-gray-500 dark:text-gray-400">Loading analytics…</p>
        </div>
      </OrganizerLayout>
    );
  }

  return (
    <OrganizerLayout>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
          <div>
            <h1 className="text-3xl font-bold">Analytics</h1>
            <p className="text-gray-600 dark:text-gray-300">
              Insights and performance for your events
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="border-gray-300 dark:border-gray-600"
          >
            <Download className="w-4 h-4 mr-2" />
            Export report
          </Button>
        </div>

        {/* Time range */}
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">Time range</span>
          <div className="flex gap-1">
            {[
              { label: '7D', value: '7d' },
              { label: '30D', value: '30d' },
              { label: '90D', value: '90d' },
              { label: '1Y', value: '1y' },
            ].map((range) => (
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

        {/* Summary cards */}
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

        {/* Charts row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
            <CardHeader>
              <CardTitle>Revenue & uploads over time</CardTitle>
              <CardDescription>
                Monthly revenue and photo uploads (last 6 months)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={revenueUploadsData}>
                    <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                    <XAxis dataKey="name" className="text-xs" />
                    <YAxis className="text-xs" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(255, 255, 255, 0.95)',
                        border: 'none',
                        borderRadius: '8px',
                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                      }}
                    />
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
                Top events by photo count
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
                      <YAxis type="category" dataKey="name" width={75} className="text-xs" tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'rgba(255, 255, 255, 0.95)',
                          border: 'none',
                          borderRadius: '8px',
                          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                        }}
                      />
                      <Bar dataKey="photos" name="Photos" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex items-center justify-center h-full text-gray-500 dark:text-gray-400 text-sm">
                    No event data yet
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Event performance table */}
        <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
          <CardHeader>
            <CardTitle>Event performance</CardTitle>
            <CardDescription>
              Key metrics per event
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              {eventPerformanceRows.length > 0 ? (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-gray-600 dark:text-gray-400">
                      <th className="pb-3 font-medium">Event</th>
                      <th className="pb-3 font-medium">Date</th>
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
                <p className="text-sm text-gray-500 dark:text-gray-400 py-6">No events yet</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </OrganizerLayout>
  );
}
