"use client";

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface OverviewChartProps {
  /** Optional real data: array of { month (0-11), year, revenue, uploads } per event/period */
  events?: { date: string; revenue: number; uploads: number }[];
}

export function OverviewChart({ events }: OverviewChartProps) {
  const data = (() => {
    if (!events || events.length === 0) {
      return [
        { name: 'Jan', revenue: 0, uploads: 0 },
        { name: 'Feb', revenue: 0, uploads: 0 },
        { name: 'Mar', revenue: 0, uploads: 0 },
        { name: 'Apr', revenue: 0, uploads: 0 },
        { name: 'May', revenue: 0, uploads: 0 },
        { name: 'Jun', revenue: 0, uploads: 0 },
      ];
    }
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
      const [year, month] = k.split('-').map(Number);
      return {
        name: MONTHS[month],
        revenue: Math.round(byMonth[k].revenue),
        uploads: byMonth[k].uploads,
      };
    });
  })();
  return (
    <div className="h-80">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
          <XAxis dataKey="name" className="text-xs" />
          <YAxis className="text-xs" />
          <Tooltip 
            contentStyle={{ 
              backgroundColor: 'rgba(255, 255, 255, 0.95)',
              border: 'none',
              borderRadius: '8px',
              boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
            }}
          />
          <Line 
            type="monotone" 
            dataKey="revenue" 
            stroke="#8b5cf6" 
            strokeWidth={3}
            dot={{ fill: '#8b5cf6', strokeWidth: 2 }}
          />
          <Line 
            type="monotone" 
            dataKey="uploads" 
            stroke="#06b6d4" 
            strokeWidth={3}
            dot={{ fill: '#06b6d4', strokeWidth: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}