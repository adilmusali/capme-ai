import type {
  AnalyticsRange,
  OrganizerFunnelSummary,
  OrganizerTimeSeriesPoint,
} from '@/lib/types';

export type AnalyticsTimeRange = AnalyticsRange;

export const ANALYTICS_TIME_RANGES: readonly { label: string; value: AnalyticsTimeRange }[] = [
  { label: '7D', value: '7d' },
  { label: '30D', value: '30d' },
  { label: '90D', value: '90d' },
  { label: '1Y', value: '1y' },
  { label: 'All', value: 'all' },
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const PLAIN_NEGATIVE_NUMBER_REGEX = /^-\d+(\.\d+)?$/;
const CSV_FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

export function getTimeRangeDays(range: AnalyticsTimeRange): number | null {
  switch (range) {
    case '7d':
      return 7;
    case '30d':
      return 30;
    case '90d':
      return 90;
    case '1y':
      return 365;
    case 'all':
      return null;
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
    case 'all':
      return 'All time';
  }
}

export interface TimeRangeBounds {
  startMs: number | null;
  endMs: number;
  prevStartMs: number | null;
}

/**
 * Computes millisecond timestamps for the active lookback window and the immediately
 * preceding comparison window of equal length. Returns null starts for 'all'.
 */
export function getTimeRangeBounds(
  range: AnalyticsTimeRange,
  now: Date = new Date()
): TimeRangeBounds {
  const endMs = now.getTime();
  const days = getTimeRangeDays(range);
  if (days === null) {
    return { startMs: null, endMs, prevStartMs: null };
  }
  const startMs = endMs - days * DAY_MS;
  return {
    startMs,
    endMs,
    prevStartMs: startMs - days * DAY_MS,
  };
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
  const { startMs, endMs, prevStartMs } = getTimeRangeBounds(range, now);
  const current: T[] = [];
  const previous: T[] = [];

  for (const item of items) {
    const ts = parseTimestamp(getDate(item));
    if (ts === null) continue;
    if (startMs === null || prevStartMs === null) {
      current.push(item);
    } else if (ts >= startMs && ts <= endMs) {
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

function formatShortMonthYear(d: Date): string {
  return `${SHORT_MONTHS[d.getMonth()]} '${String(d.getFullYear()).slice(-2)}`;
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function formatPct(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return '—';
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

function buildTwelveMonthlyBuckets(now: Date): {
  year: number;
  month: number;
  name: string;
  start: number;
  end: number;
}[] {
  const buckets = [];
  for (let i = 11; i >= 0; i--) {
    const startDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const endDate = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59, 999);
    buckets.push({
      year: startDate.getFullYear(),
      month: startDate.getMonth(),
      name: SHORT_MONTHS[startDate.getMonth()],
      start: startDate.getTime(),
      end: endDate.getTime(),
    });
  }
  return buckets;
}

function createAllTimeBuckets(
  earliestMs: number | null,
  now: Date
): { name: string; start: number; end: number; revenue: number; uploads: number; qrScans: number; claims: number; paidDownloads: number }[] {
  const defaultStart = new Date(now.getFullYear(), now.getMonth() - 11, 1).getTime();
  const currentMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999).getTime();

  if (earliestMs === null || earliestMs >= defaultStart) {
    return buildTwelveMonthlyBuckets(now).map((b) => ({
      name: b.name,
      start: b.start,
      end: b.end,
      revenue: 0,
      uploads: 0,
      qrScans: 0,
      claims: 0,
      paidDownloads: 0,
    }));
  }

  const earliestDate = new Date(earliestMs);
  const spanStart = new Date(earliestDate.getFullYear(), earliestDate.getMonth(), 1).getTime();
  const totalSpan = Math.max(DAY_MS, currentMonthEnd - spanStart);
  const bucketCount = 12;
  const bucketSpan = totalSpan / bucketCount;

  return Array.from({ length: bucketCount }, (_, i) => {
    const start = spanStart + i * bucketSpan;
    const end = i === bucketCount - 1 ? currentMonthEnd : start + bucketSpan;
    return {
      name: formatShortMonthYear(new Date(end)),
      start,
      end,
      revenue: 0,
      uploads: 0,
      qrScans: 0,
      claims: 0,
      paidDownloads: 0,
    };
  });
}

function createRangeBuckets(
  range: AnalyticsTimeRange,
  earliestMs: number | null,
  now: Date
): {
  name: string;
  start: number;
  end: number;
  revenue: number;
  uploads: number;
  qrScans: number;
  claims: number;
  paidDownloads: number;
}[] {
  if (range === 'all') {
    return createAllTimeBuckets(earliestMs, now);
  }

  if (range === '1y') {
    return buildTwelveMonthlyBuckets(now).map((b) => ({
      name: b.name,
      start: b.start,
      end: b.end,
      revenue: 0,
      uploads: 0,
      qrScans: 0,
      claims: 0,
      paidDownloads: 0,
    }));
  }

  const totalDays = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const bucketCount = range === '7d' ? 7 : 10;
  const bucketSpanMs = (totalDays * DAY_MS) / bucketCount;
  const endMs = now.getTime();
  const startMs = endMs - totalDays * DAY_MS;

  return Array.from({ length: bucketCount }, (_, i) => {
    const start = startMs + i * bucketSpanMs;
    const end = i === bucketCount - 1 ? endMs : start + bucketSpanMs;
    return {
      name: formatShortDay(new Date(end)),
      start,
      end,
      revenue: 0,
      uploads: 0,
      qrScans: 0,
      claims: 0,
      paidDownloads: 0,
    };
  });
}

function findBucketIndex(
  buckets: readonly { start: number; end: number }[],
  timestampMs: number
): number {
  if (buckets.length === 0) return -1;
  const firstStart = buckets[0].start;
  const lastEnd = buckets[buckets.length - 1].end;
  if (timestampMs < firstStart || timestampMs > lastEnd) return -1;

  for (let i = 0; i < buckets.length; i++) {
    if (timestampMs <= buckets[i].end) {
      return i;
    }
  }
  return buckets.length - 1;
}

export interface ActivityTimeSeriesInput {
  scans: readonly { scannedAt: string }[];
  uploads: readonly { createdAt: string }[];
  claims: readonly { createdAt: string }[];
  payments: readonly { createdAt: string; amount: number }[];
  /** Optional earliest date (for example, earliest event date) used to frame the 'all' range. */
  earliestDate?: string | null;
}

/**
 * Buckets real scan, upload, claim, and payment activity timestamps into chart points
 * matching the selected time range.
 */
export function buildActivityTimeSeriesData(
  input: ActivityTimeSeriesInput,
  range: AnalyticsTimeRange,
  now: Date = new Date()
): OrganizerTimeSeriesPoint[] {
  let earliestMs: number | null = parseTimestamp(input.earliestDate);
  const trackEarliest = (ts: number | null) => {
    if (ts === null) return;
    if (earliestMs === null || ts < earliestMs) {
      earliestMs = ts;
    }
  };

  if (range === 'all') {
    for (const s of input.scans) trackEarliest(parseTimestamp(s.scannedAt));
    for (const u of input.uploads) trackEarliest(parseTimestamp(u.createdAt));
    for (const c of input.claims) trackEarliest(parseTimestamp(c.createdAt));
    for (const p of input.payments) trackEarliest(parseTimestamp(p.createdAt));
  }

  const buckets = createRangeBuckets(range, earliestMs, now);

  for (const scan of input.scans) {
    const ts = parseTimestamp(scan.scannedAt);
    if (ts === null) continue;
    const idx = findBucketIndex(buckets, ts);
    if (idx >= 0) {
      buckets[idx].qrScans += 1;
    }
  }

  for (const upload of input.uploads) {
    const ts = parseTimestamp(upload.createdAt);
    if (ts === null) continue;
    const idx = findBucketIndex(buckets, ts);
    if (idx >= 0) {
      buckets[idx].uploads += 1;
    }
  }

  for (const claim of input.claims) {
    const ts = parseTimestamp(claim.createdAt);
    if (ts === null) continue;
    const idx = findBucketIndex(buckets, ts);
    if (idx >= 0) {
      buckets[idx].claims += 1;
    }
  }

  for (const payment of input.payments) {
    const ts = parseTimestamp(payment.createdAt);
    if (ts === null) continue;
    const idx = findBucketIndex(buckets, ts);
    if (idx >= 0) {
      buckets[idx].paidDownloads += 1;
      buckets[idx].revenue += Number.isFinite(payment.amount) ? payment.amount : 0;
    }
  }

  return buckets.map((b) => ({
    name: b.name,
    revenue: roundCurrency(b.revenue),
    uploads: b.uploads,
    qrScans: b.qrScans,
    claims: b.claims,
    paidDownloads: b.paidDownloads,
  }));
}

/**
 * Aggregates event revenue and upload counts into chart buckets matching the active range.
 * Prefer buildActivityTimeSeriesData when per-record activity timestamps are available.
 */
export function buildTimeSeriesChartData(
  events: readonly { date: string; revenue: number; uploads: number }[],
  range: AnalyticsTimeRange,
  now: Date = new Date()
): TimeSeriesPoint[] {
  let earliestMs: number | null = null;
  if (range === 'all') {
    for (const e of events) {
      const ts = parseTimestamp(e.date);
      if (ts !== null && (earliestMs === null || ts < earliestMs)) {
        earliestMs = ts;
      }
    }
  }

  const buckets = createRangeBuckets(range, earliestMs, now);

  for (const e of events) {
    const ts = parseTimestamp(e.date);
    if (ts === null) continue;
    const idx = findBucketIndex(buckets, ts);
    if (idx >= 0) {
      buckets[idx].revenue += e.revenue ?? 0;
      buckets[idx].uploads += e.uploads ?? 0;
    }
  }

  return buckets.map((b) => ({
    name: b.name,
    revenue: roundCurrency(b.revenue),
    uploads: b.uploads,
  }));
}

export interface FunnelMetricsInput {
  qrScans: number;
  uploadQrScans: number;
  findPhotosQrScans: number;
  uploads: number;
  claims: number;
  matchedMediaTotal: number;
  paidDownloads: number;
  revenue: number;
}

/**
 * Computes bounded progress bars, conversion rates, and plain-English subtexts for the
 * four-stage guest conversion funnel without dividing people by media file counts.
 */
export function computeFunnelMetrics(input: FunnelMetricsInput): OrganizerFunnelSummary {
  const qrScans = Math.max(0, Math.floor(Number.isFinite(input.qrScans) ? input.qrScans : 0));
  const uploadQrScans = Math.max(
    0,
    Math.floor(Number.isFinite(input.uploadQrScans) ? input.uploadQrScans : 0)
  );
  const findPhotosQrScans = Math.max(
    0,
    Math.floor(Number.isFinite(input.findPhotosQrScans) ? input.findPhotosQrScans : 0)
  );
  const uploads = Math.max(0, Math.floor(Number.isFinite(input.uploads) ? input.uploads : 0));
  const claims = Math.max(0, Math.floor(Number.isFinite(input.claims) ? input.claims : 0));
  const matchedMediaTotal = Math.max(
    0,
    Math.floor(Number.isFinite(input.matchedMediaTotal) ? input.matchedMediaTotal : 0)
  );
  const paidDownloads = Math.max(
    0,
    Math.floor(Number.isFinite(input.paidDownloads) ? input.paidDownloads : 0)
  );
  const revenue = Math.max(0, roundCurrency(Number.isFinite(input.revenue) ? input.revenue : 0));

  const averageOrderValue = paidDownloads > 0 ? roundCurrency(revenue / paidDownloads) : 0;
  const avgPhotosPerScan = qrScans > 0 ? roundOneDecimal(uploads / qrScans) : null;
  const avgMatchesPerClaim = claims > 0 ? roundOneDecimal(matchedMediaTotal / claims) : null;

  const scanToClaimPct = qrScans > 0 ? roundOneDecimal((claims / qrScans) * 100) : null;
  const claimToPaidPct = claims > 0 ? roundOneDecimal((paidDownloads / claims) * 100) : null;
  const scanToPaidPct = qrScans > 0 ? roundOneDecimal((paidDownloads / qrScans) * 100) : null;

  const uploadsProgressPct =
    qrScans > 0 ? Math.min(100, Math.round((uploads / qrScans) * 100)) : uploads > 0 ? 100 : 0;
  const claimsProgressPct =
    qrScans > 0 ? Math.min(100, Math.round((claims / qrScans) * 100)) : claims > 0 ? 100 : 0;
  const paidProgressPct =
    claims > 0
      ? Math.min(100, Math.round((paidDownloads / claims) * 100))
      : paidDownloads > 0
        ? 100
        : 0;

  let uploadsSubtext = 'No uploads yet';
  if (qrScans > 0 && avgPhotosPerScan !== null) {
    uploadsSubtext = `${avgPhotosPerScan} ${avgPhotosPerScan === 1 ? 'file' : 'files'} / scan`;
  } else if (uploads > 0) {
    uploadsSubtext = 'Organizer & guest uploads';
  }

  let claimsSubtext = 'No claims yet';
  if (qrScans > 0) {
    const matchSuffix =
      avgMatchesPerClaim !== null && avgMatchesPerClaim > 0
        ? ` · ${avgMatchesPerClaim} avg matches`
        : '';
    claimsSubtext = `${formatPct(scanToClaimPct)} of scans${matchSuffix}`;
  } else if (claims > 0 && avgMatchesPerClaim !== null && avgMatchesPerClaim > 0) {
    claimsSubtext = `${avgMatchesPerClaim} avg matches / claim`;
  } else if (claims > 0) {
    claimsSubtext = 'Guest selfie claims';
  }

  let paidSubtext = 'No paid downloads yet';
  if (claims > 0) {
    paidSubtext = `${formatPct(claimToPaidPct)} of claims`;
  } else if (paidDownloads > 0) {
    paidSubtext = 'Direct paid downloads';
  }

  return {
    qrScans,
    uploadQrScans,
    findPhotosQrScans,
    uploads,
    claims,
    matchedMediaTotal,
    paidDownloads,
    revenue,
    averageOrderValue,
    uploadsProgressPct,
    claimsProgressPct,
    paidProgressPct,
    uploadsSubtext,
    claimsSubtext,
    paidSubtext,
    scanToClaimPct,
    claimToPaidPct,
    scanToPaidPct,
    avgPhotosPerScan,
    avgMatchesPerClaim,
  };
}

/**
 * Escapes a CSV cell and neutralizes spreadsheet formula injection for string values
 * starting with '=', '+', '-', '@', tab, or carriage return (preserving plain negative numbers).
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value == null) return '';
  let str = String(value);

  if (typeof value === 'string') {
    const trimmed = str.trimStart();
    if (
      trimmed.length > 0 &&
      CSV_FORMULA_PREFIX_REGEX.test(trimmed) &&
      !PLAIN_NEGATIVE_NUMBER_REGEX.test(trimmed)
    ) {
      str = `'${str}`;
    }
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface AnalyticsExportRow {
  name: string;
  date: string;
  status?: string;
  qrScans: number;
  photos: number;
  claims: number;
  paidDownloads?: number;
  claimConversionPct?: number | null;
  revenue: number;
}

/**
 * Builds a UTF-8 BOM CSV report with per-event funnel metrics and a TOTAL summary row.
 */
export function buildOrganizerAnalyticsCsv(
  rows: readonly AnalyticsExportRow[],
  range: AnalyticsTimeRange
): string {
  const header = [
    'Event',
    'Date',
    'Status',
    'QR Scans',
    'Photos Uploaded',
    'Photo Claims',
    'Paid Downloads',
    'Claim Conversion (%)',
    'Revenue (USD)',
    'Range',
  ];
  const rangeLabel = range.toUpperCase();

  let totalQrScans = 0;
  let totalPhotos = 0;
  let totalClaims = 0;
  let totalPaidDownloads = 0;
  let totalRevenue = 0;

  const dataLines = rows.map((row) => {
    const paid = row.paidDownloads ?? 0;
    const conversion =
      row.claimConversionPct !== undefined
        ? row.claimConversionPct
        : row.claims > 0
          ? roundOneDecimal((paid / row.claims) * 100)
          : null;

    totalQrScans += row.qrScans;
    totalPhotos += row.photos;
    totalClaims += row.claims;
    totalPaidDownloads += paid;
    totalRevenue += row.revenue;

    return [
      row.name,
      row.date,
      row.status ?? '',
      row.qrScans,
      row.photos,
      row.claims,
      paid,
      conversion === null ? '—' : conversion.toFixed(1),
      row.revenue.toFixed(2),
      rangeLabel,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const totalConversion =
    totalClaims > 0 ? roundOneDecimal((totalPaidDownloads / totalClaims) * 100) : null;
  const totalLine = [
    'TOTAL',
    '',
    '',
    totalQrScans,
    totalPhotos,
    totalClaims,
    totalPaidDownloads,
    totalConversion === null ? '—' : totalConversion.toFixed(1),
    totalRevenue.toFixed(2),
    rangeLabel,
  ]
    .map(escapeCsvCell)
    .join(',');

  return `\uFEFF${[header.map(escapeCsvCell).join(','), ...dataLines, totalLine].join('\n')}`;
}
