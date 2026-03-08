"use client";

import { useState } from 'react';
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

const REVENUE_UPLOADS_DATA = [
  { name: 'Jan', revenue: 1240, uploads: 420 },
  { name: 'Feb', revenue: 980, uploads: 310 },
  { name: 'Mar', revenue: 1560, uploads: 580 },
  { name: 'Apr', revenue: 1890, uploads: 720 },
  { name: 'May', revenue: 2100, uploads: 890 },
  { name: 'Jun', revenue: 2390, uploads: 950 },
];

const PHOTOS_BY_EVENT_DATA = [
  { name: 'Summer Wedding 2024', photos: 234, fill: '#8b5cf6' },
  { name: 'College Reunion', photos: 445, fill: '#06b6d4' },
  { name: 'Corporate Retreat', photos: 156, fill: '#10b981' },
  { name: 'Birthday Party', photos: 89, fill: '#f59e0b' },
];

const TOP_EVENTS = [
  { name: 'Summer Wedding 2024', date: '2024-06-15', photos: 234, claims: 45, revenue: 180.0 },
  { name: 'College Reunion', date: '2024-06-05', photos: 445, claims: 78, revenue: 312.0 },
  { name: 'Corporate Retreat', date: '2024-06-10', photos: 156, claims: 23, revenue: 92.0 },
  { name: 'Birthday Party', date: '2024-06-08', photos: 89, claims: 12, revenue: 48.0 },
];

export default function OrganizerAnalyticsPage() {
  const [timeRange, setTimeRange] = useState('30d');

  const summaryStats = [
    {
      title: 'Total Revenue',
      value: '$1,247',
      change: '+12%',
      changeType: 'positive' as const,
      icon: DollarSign,
      color: 'text-green-500',
    },
    {
      title: 'Total Photos',
      value: '2,847',
      change: '+8%',
      changeType: 'positive' as const,
      icon: Camera,
      color: 'text-purple-500',
    },
    {
      title: 'Photo Claims',
      value: '158',
      change: '+23',
      changeType: 'positive' as const,
      icon: Eye,
      color: 'text-cyan-500',
    },
    {
      title: 'Downloads',
      value: '342',
      change: '+15%',
      changeType: 'positive' as const,
      icon: TrendingUp,
      color: 'text-orange-500',
    },
  ];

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
                    <p
                      className={`text-sm ${
                        stat.changeType === 'positive'
                          ? 'text-green-600 dark:text-green-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {stat.change} vs previous period
                    </p>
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
                Monthly revenue and photo uploads
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={REVENUE_UPLOADS_DATA}>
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
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={PHOTOS_BY_EVENT_DATA}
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
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Event performance table */}
        <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/15 shadow-xl shadow-black/5 dark:shadow-black/20">
          <CardHeader>
            <CardTitle>Event performance</CardTitle>
            <CardDescription>
              Key metrics per event in the selected period
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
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
                  {TOP_EVENTS.map((evt) => (
                    <tr key={evt.name} className="border-b last:border-0">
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
            </div>
          </CardContent>
        </Card>
      </div>
    </OrganizerLayout>
  );
}
