"use client";

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import {
  buildTimeSeriesChartData,
  type AnalyticsTimeRange,
  type TimeSeriesPoint,
} from '@/lib/analytics';

const AXIS_TICK_STYLE = {
  fill: 'hsl(var(--muted-foreground))',
  fontSize: 12,
};

const AXIS_LINE_STYLE = {
  stroke: 'hsl(var(--border))',
};

const TOOLTIP_CONTENT_STYLE = {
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

export interface OverviewChartProps {
  /** Real event data to aggregate across the active time range when `series` is omitted. */
  events?: { date: string; revenue: number; uploads: number }[];
  /** Optional pre-bucketed activity series from /api/organizer/analytics. */
  series?: TimeSeriesPoint[];
  timeRange?: AnalyticsTimeRange;
}

export function OverviewChart({ events = [], series, timeRange = '1y' }: OverviewChartProps) {
  const data = series ?? buildTimeSeriesChartData(events, timeRange);
  const hasActivity = data.some((point) => point.revenue > 0 || point.uploads > 0);

  if (!hasActivity) {
    return (
      <div className="flex h-80 items-center justify-center text-sm text-muted-foreground">
        No activity recorded in this time range
      </div>
    );
  }

  return (
    <div className="h-80">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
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
            contentStyle={TOOLTIP_CONTENT_STYLE}
            labelStyle={TOOLTIP_LABEL_STYLE}
            itemStyle={TOOLTIP_ITEM_STYLE}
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
