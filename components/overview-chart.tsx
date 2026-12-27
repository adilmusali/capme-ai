"use client";

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { buildTimeSeriesChartData, type AnalyticsTimeRange } from '@/lib/analytics';

export interface OverviewChartProps {
  /** Real event data to aggregate across the active time range. */
  events?: { date: string; revenue: number; uploads: number }[];
  timeRange?: AnalyticsTimeRange;
}

export function OverviewChart({ events = [], timeRange = '1y' }: OverviewChartProps) {
  const data = buildTimeSeriesChartData(events, timeRange);

  return (
    <div className="h-80">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
          <XAxis dataKey="name" className="text-xs" />
          <YAxis className="text-xs" />
          <Tooltip
            contentStyle={{
              backgroundColor: 'hsl(var(--popover))',
              color: 'hsl(var(--popover-foreground))',
              border: '1px solid hsl(var(--border))',
              borderRadius: '8px',
              boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.15)',
            }}
          />
          <Line
            type="monotone"
            dataKey="revenue"
            name="Revenue ($)"
            stroke="#8b5cf6"
            strokeWidth={3}
            dot={{ fill: '#8b5cf6', strokeWidth: 2 }}
          />
          <Line
            type="monotone"
            dataKey="uploads"
            name="Uploads"
            stroke="#06b6d4"
            strokeWidth={3}
            dot={{ fill: '#06b6d4', strokeWidth: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
