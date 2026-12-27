export type AnalyticsTimeRange = '7d' | '30d' | '90d' | '1y';

export const ANALYTICS_TIME_RANGES: readonly { label: string; value: AnalyticsTimeRange }[] = [
  { label: '7D', value: '7d' },
  { label: '30D', value: '30d' },
  { label: '90D', value: '90d' },
  { label: '1Y', value: '1y' },
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getTimeRangeDays(range: AnalyticsTimeRange): number {
  switch (range) {
    case '7d':
      return 7;
    case '30d':
      return 30;
    case '90d':
      return 90;
    case '1y':
      return 365;
  }
}

export function getTimeRangeDescription(range: AnalyticsTimeRange): string {
  switch (range) {
    case '7d':
      return 'Last 7 days';
    case '30d':
      return 'Last 30 days';
    case '90d':
      return 'Last 90 days';
    case '1y':
      return 'Last 12 months';
  }
}

function parseTimestamp(value: string | null | undefined): number | null {
  if (!value) return null;
  const ts = new Date(value).getTime();
  return Number.isNaN(ts) ? null : ts;
}

/**
 * Splits items into those falling inside the selected lookback window and those inside
 * the immediately preceding window of equal length for period-over-period comparisons.
 */
export function filterByTimeRange<T>(
  items: readonly T[],
  getDate: (item: T) => string | null | undefined,
  range: AnalyticsTimeRange,
  now: Date = new Date()
): { current: T[]; previous: T[] } {
  const days = getTimeRangeDays(range);
  const endMs = now.getTime();
  const startMs = endMs - days * DAY_MS;
  const prevStartMs = startMs - days * DAY_MS;

  const current: T[] = [];
  const previous: T[] = [];

  for (const item of items) {
    const ts = parseTimestamp(getDate(item));
    if (ts === null) continue;
    if (ts >= startMs && ts <= endMs) {
      current.push(item);
    } else if (ts >= prevStartMs && ts < startMs) {
      previous.push(item);
    }
  }

  return { current, previous };
}

export function formatPeriodDelta(
  currentValue: number,
  previousValue: number
): { label: string; changeType: 'positive' | 'negative' } {
  if (previousValue <= 0) {
    if (currentValue <= 0) {
      return { label: '', changeType: 'positive' };
    }
    return { label: '+100%', changeType: 'positive' };
  }
  const pct = Math.round(((currentValue - previousValue) / previousValue) * 100);
  return {
    label: pct >= 0 ? `+${pct}%` : `${pct}%`,
    changeType: pct >= 0 ? 'positive' : 'negative',
  };
}

export interface TimeSeriesPoint {
  name: string;
  revenue: number;
  uploads: number;
}

function formatShortDay(d: Date): string {
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/**
 * Aggregates event revenue and upload counts into chart buckets matching the active range.
 */
export function buildTimeSeriesChartData(
  events: readonly { date: string; revenue: number; uploads: number }[],
  range: AnalyticsTimeRange,
  now: Date = new Date()
): TimeSeriesPoint[] {
  if (range === '1y') {
    const buckets: { year: number; month: number; name: string; revenue: number; uploads: number }[] =
      [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      buckets.push({
        year: d.getFullYear(),
        month: d.getMonth(),
        name: SHORT_MONTHS[d.getMonth()],
        revenue: 0,
        uploads: 0,
      });
    }
    for (const e of events) {
      const ts = parseTimestamp(e.date);
      if (ts === null) continue;
      const dt = new Date(ts);
      const bucket = buckets.find(
        (b) => b.year === dt.getFullYear() && b.month === dt.getMonth()
      );
      if (bucket) {
        bucket.revenue += e.revenue ?? 0;
        bucket.uploads += e.uploads ?? 0;
      }
    }
    return buckets.map((b) => ({
      name: b.name,
      revenue: Math.round(b.revenue * 100) / 100,
      uploads: b.uploads,
    }));
  }

  const totalDays = getTimeRangeDays(range);
  const bucketCount = range === '7d' ? 7 : 6;
  const bucketSpanMs = (totalDays * DAY_MS) / bucketCount;
  const endMs = now.getTime();
  const startMs = endMs - totalDays * DAY_MS;

  const buckets = Array.from({ length: bucketCount }, (_, i) => {
    const bucketStart = startMs + i * bucketSpanMs;
    const bucketEnd = i === bucketCount - 1 ? endMs : bucketStart + bucketSpanMs;
    return {
      start: bucketStart,
      end: bucketEnd,
      name: formatShortDay(new Date(bucketEnd)),
      revenue: 0,
      uploads: 0,
    };
  });

  for (const e of events) {
    const ts = parseTimestamp(e.date);
    if (ts === null || ts < startMs || ts > endMs) continue;
    const idx = Math.min(
      bucketCount - 1,
      Math.max(0, Math.floor((ts - startMs) / bucketSpanMs))
    );
    buckets[idx].revenue += e.revenue ?? 0;
    buckets[idx].uploads += e.uploads ?? 0;
  }

  return buckets.map((b) => ({
    name: b.name,
    revenue: Math.round(b.revenue * 100) / 100,
    uploads: b.uploads,
  }));
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value == null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface AnalyticsExportRow {
  name: string;
  date: string;
  qrScans: number;
  photos: number;
  claims: number;
  revenue: number;
}

export function buildOrganizerAnalyticsCsv(
  rows: readonly AnalyticsExportRow[],
  range: AnalyticsTimeRange
): string {
  const header = ['Event', 'Date', 'QR Scans', 'Photos', 'Claims', 'Revenue (USD)', 'Range'];
  const lines = [
    header.map(escapeCsvCell).join(','),
    ...rows.map((row) =>
      [
        row.name,
        row.date,
        row.qrScans,
        row.photos,
        row.claims,
        row.revenue.toFixed(2),
        range.toUpperCase(),
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  return lines.join('\n');
}
