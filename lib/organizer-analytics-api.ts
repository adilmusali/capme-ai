import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase';
import type {
  Event,
  OrganizerAnalyticsMetric,
  OrganizerAnalyticsResponse,
  OrganizerEventOption,
  OrganizerEventPerformanceRow,
  QrScanSource,
} from '@/lib/types';
import {
  buildActivityTimeSeriesData,
  computeFunnelMetrics,
  filterByTimeRange,
  formatPeriodDelta,
  getTimeRangeBounds,
  type AnalyticsTimeRange,
} from '@/lib/analytics';
import { logger } from '@/lib/logger';

const EVENT_STATUSES: readonly Event['status'][] = ['active', 'completed', 'draft'];
const EVENTS_PAGE_SIZE = 200;
const ACTIVITY_PAGE_SIZE = 1000;
const DEFAULT_MAX_PAGES = 100;

function toEventStatus(value: string | null | undefined): Event['status'] {
  return EVENT_STATUSES.includes(value as Event['status'])
    ? (value as Event['status'])
    : 'active';
}

function toQrScanSource(value: string | null | undefined): QrScanSource {
  return value === 'find_photos' ? 'find_photos' : 'upload';
}

export interface PagedQueryResult<T> {
  data: T[] | null;
  error: { code?: string; message: string } | null;
}

export class SupabaseQueryError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'SupabaseQueryError';
    this.code = code;
  }
}

/**
 * Fetches every row from a paginated Supabase query using .range(from, to) loops
 * until a page returns fewer rows than pageSize.
 */
export async function fetchAllPagedRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PagedQueryResult<T>>,
  pageSize: number = ACTIVITY_PAGE_SIZE,
  maxPages: number = DEFAULT_MAX_PAGES
): Promise<T[]> {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const safeMaxPages = Math.max(1, Math.floor(maxPages));
  const allRows: T[] = [];

  for (let page = 0; page < safeMaxPages; page++) {
    const from = page * safePageSize;
    const to = from + safePageSize - 1;
    const { data, error } = await fetchPage(from, to);

    if (error) {
      throw new SupabaseQueryError(error.message, error.code);
    }

    const rows = data ?? [];
    allRows.push(...rows);

    if (rows.length < safePageSize) {
      break;
    }
  }

  return allRows;
}

export interface QrScanActivityRow {
  event_id: string;
  scanned_at: string;
  source: QrScanSource;
}

export interface QrScanRowsResult {
  rows: QrScanActivityRow[];
  hasScanSourceBreakdown: boolean;
}

export interface UploadTimestampRow {
  event_id: string;
  created_at: string;
}

export interface ClaimActivityRow {
  event_id: string;
  payment_status: string;
  matched_media_ids: string[];
  created_at: string;
}

export interface PaymentActivityRow {
  event_id: string | null;
  amount: number;
  status: string;
  created_at: string;
}

/**
 * Loads all events owned by the organizer (paged via RLS client) for analytics filtering and rollups.
 */
export async function fetchOwnedEventsForAnalytics(
  organizerId: string,
  client: SupabaseClient<Database>
): Promise<OrganizerEventOption[]> {
  const rows = await fetchAllPagedRows<{
    id: string;
    name: string;
    date: string;
    status: string | null;
  }>(
    (from, to) =>
      client
        .from('events')
        .select('id, name, date, status')
        .eq('organizer_id', organizerId)
        .order('date', { ascending: false })
        .range(from, to),
    EVENTS_PAGE_SIZE
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    date: row.date,
    status: toEventStatus(row.status),
  }));
}

/**
 * Loads QR scan timestamps (and optional source attribution) for the target events.
 * Gracefully falls back when the qr_scan_events.source column has not been migrated yet.
 */
export async function fetchQrScanRows(
  eventIds: readonly string[],
  prevStartIso: string | null,
  client: SupabaseClient<Database>
): Promise<QrScanRowsResult> {
  if (eventIds.length === 0) {
    return { rows: [], hasScanSourceBreakdown: true };
  }

  const ids = [...eventIds];

  try {
    const rawRows = await fetchAllPagedRows<{
      event_id: string;
      scanned_at: string;
      source?: string | null;
    }>((from, to) => {
      let query = client
        .from('qr_scan_events')
        .select('event_id, scanned_at, source')
        .in('event_id', ids);

      if (prevStartIso) {
        query = query.gte('scanned_at', prevStartIso);
      }

      return query.order('scanned_at', { ascending: true }).range(from, to);
    }, ACTIVITY_PAGE_SIZE);

    return {
      rows: rawRows.map((row) => ({
        event_id: row.event_id,
        scanned_at: row.scanned_at,
        source: toQrScanSource(row.source),
      })),
      hasScanSourceBreakdown: true,
    };
  } catch (err) {
    const code = err instanceof SupabaseQueryError ? err.code : undefined;
    const message = err instanceof Error ? err.message : String(err);
    const missingSourceColumn =
      code === '42703' ||
      (message.toLowerCase().includes('source') &&
        message.toLowerCase().includes('does not exist'));

    if (!missingSourceColumn) {
      // Retry path only applies to missing source column; rethrow real DB/RLS errors.
      throw err;
    }

    logger.warn('qr_scan_events.source column missing; loading scans without source breakdown', {
      helper: 'fetchQrScanRows',
    });

    const fallbackRows = await fetchAllPagedRows<{
      event_id: string;
      scanned_at: string;
    }>((from, to) => {
      let query = client
        .from('qr_scan_events')
        .select('event_id, scanned_at')
        .in('event_id', ids);

      if (prevStartIso) {
        query = query.gte('scanned_at', prevStartIso);
      }

      return query.order('scanned_at', { ascending: true }).range(from, to);
    }, ACTIVITY_PAGE_SIZE);

    return {
      rows: fallbackRows.map((row) => ({
        event_id: row.event_id,
        scanned_at: row.scanned_at,
        source: 'upload',
      })),
      hasScanSourceBreakdown: false,
    };
  }
}

/**
 * Loads upload event_id and created_at timestamps for the target events via RLS.
 */
export async function fetchUploadTimestampRows(
  eventIds: readonly string[],
  prevStartIso: string | null,
  client: SupabaseClient<Database>
): Promise<UploadTimestampRow[]> {
  if (eventIds.length === 0) {
    return [];
  }

  const ids = [...eventIds];

  return fetchAllPagedRows<UploadTimestampRow>((from, to) => {
    let query = client
      .from('uploads')
      .select('event_id, created_at')
      .in('event_id', ids);

    if (prevStartIso) {
      query = query.gte('created_at', prevStartIso);
    }

    return query.order('created_at', { ascending: true }).range(from, to);
  }, ACTIVITY_PAGE_SIZE);
}

/**
 * Loads claim activity metadata (status, matched media IDs, created_at) via RLS.
 */
export async function fetchClaimActivityRows(
  eventIds: readonly string[],
  prevStartIso: string | null,
  client: SupabaseClient<Database>
): Promise<ClaimActivityRow[]> {
  if (eventIds.length === 0) {
    return [];
  }

  const ids = [...eventIds];

  const rows = await fetchAllPagedRows<{
    event_id: string;
    payment_status: string | null;
    matched_media_ids: string[] | null;
    created_at: string;
  }>((from, to) => {
    let query = client
      .from('claims')
      .select('event_id, payment_status, matched_media_ids, created_at')
      .in('event_id', ids);

    if (prevStartIso) {
      query = query.gte('created_at', prevStartIso);
    }

    return query.order('created_at', { ascending: true }).range(from, to);
  }, ACTIVITY_PAGE_SIZE);

  return rows.map((row) => ({
    event_id: row.event_id,
    payment_status: row.payment_status ?? 'pending',
    matched_media_ids: Array.isArray(row.matched_media_ids) ? row.matched_media_ids : [],
    created_at: row.created_at,
  }));
}

/**
 * Loads payment activity metadata (amount, status, created_at) for the target events via RLS.
 */
export async function fetchPaymentActivityRows(
  eventIds: readonly string[],
  prevStartIso: string | null,
  client: SupabaseClient<Database>
): Promise<PaymentActivityRow[]> {
  if (eventIds.length === 0) {
    return [];
  }

  const ids = [...eventIds];

  const rows = await fetchAllPagedRows<{
    event_id: string | null;
    amount: number | string;
    status: string | null;
    created_at: string;
  }>((from, to) => {
    let query = client
      .from('payments')
      .select('event_id, amount, status, created_at')
      .in('event_id', ids);

    if (prevStartIso) {
      query = query.gte('created_at', prevStartIso);
    }

    return query.order('created_at', { ascending: true }).range(from, to);
  }, ACTIVITY_PAGE_SIZE);

  return rows.map((row) => {
    const parsedAmount = Number(row.amount);
    return {
      event_id: row.event_id,
      amount: Number.isFinite(parsedAmount) ? parsedAmount : 0,
      status: row.status ?? 'pending',
      created_at: row.created_at,
    };
  });
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function buildMetric(currentValue: number, previousValue: number): OrganizerAnalyticsMetric {
  return {
    value: currentValue,
    previousValue,
    delta: formatPeriodDelta(currentValue, previousValue),
  };
}

function findEarliestEventDate(events: readonly OrganizerEventOption[]): string | null {
  let earliestDate: string | null = null;
  let earliestMs = Infinity;

  for (const event of events) {
    if (!event.date) continue;
    const ts = new Date(event.date).getTime();
    if (!Number.isNaN(ts) && ts < earliestMs) {
      earliestMs = ts;
      earliestDate = event.date;
    }
  }

  return earliestDate;
}

export interface AggregateOrganizerAnalyticsInput {
  allEvents: readonly OrganizerEventOption[];
  scopedEvents: readonly OrganizerEventOption[];
  eventId: string | null;
  range: AnalyticsTimeRange;
  hasScanSourceBreakdown: boolean;
  scans: readonly QrScanActivityRow[];
  uploads: readonly UploadTimestampRow[];
  claims: readonly ClaimActivityRow[];
  payments: readonly PaymentActivityRow[];
  now?: Date;
}

/**
 * Aggregates raw organizer activity rows into KPI summaries, a four-stage conversion funnel,
 * an activity-timestamp time series, and per-event performance rows for the active window.
 */
export function aggregateOrganizerAnalytics(
  input: AggregateOrganizerAnalyticsInput
): OrganizerAnalyticsResponse {
  const now = input.now ?? new Date();
  const { range, scopedEvents } = input;
  const succeededPayments = input.payments.filter((p) => p.status === 'succeeded');

  const scanWindows = filterByTimeRange(input.scans, (s) => s.scanned_at, range, now);
  const uploadWindows = filterByTimeRange(input.uploads, (u) => u.created_at, range, now);
  const claimWindows = filterByTimeRange(input.claims, (c) => c.created_at, range, now);
  const paymentWindows = filterByTimeRange(succeededPayments, (p) => p.created_at, range, now);
  const eventWindows = filterByTimeRange(scopedEvents, (e) => e.date, range, now);

  const currentRevenue = roundCurrency(
    paymentWindows.current.reduce((sum, p) => sum + p.amount, 0)
  );
  const previousRevenue = roundCurrency(
    paymentWindows.previous.reduce((sum, p) => sum + p.amount, 0)
  );

  const currentQrScans = scanWindows.current.length;
  const previousQrScans = scanWindows.previous.length;
  const currentUploads = uploadWindows.current.length;
  const previousUploads = uploadWindows.previous.length;
  const currentClaims = claimWindows.current.length;
  const previousClaims = claimWindows.previous.length;
  const currentPaidDownloads = paymentWindows.current.length;
  const previousPaidDownloads = paymentWindows.previous.length;

  let uploadQrScans = 0;
  let findPhotosQrScans = 0;
  const perEvent = new Map<
    string,
    {
      qrScans: number;
      uploadQrScans: number;
      findPhotosQrScans: number;
      photos: number;
      claims: number;
      paidDownloads: number;
      revenue: number;
    }
  >();

  const ensureEventBucket = (id: string) => {
    let bucket = perEvent.get(id);
    if (!bucket) {
      bucket = {
        qrScans: 0,
        uploadQrScans: 0,
        findPhotosQrScans: 0,
        photos: 0,
        claims: 0,
        paidDownloads: 0,
        revenue: 0,
      };
      perEvent.set(id, bucket);
    }
    return bucket;
  };

  for (const scan of scanWindows.current) {
    const bucket = ensureEventBucket(scan.event_id);
    bucket.qrScans += 1;
    if (scan.source === 'find_photos') {
      findPhotosQrScans += 1;
      bucket.findPhotosQrScans += 1;
    } else {
      uploadQrScans += 1;
      bucket.uploadQrScans += 1;
    }
  }

  for (const upload of uploadWindows.current) {
    ensureEventBucket(upload.event_id).photos += 1;
  }

  let matchedMediaTotal = 0;
  for (const claim of claimWindows.current) {
    ensureEventBucket(claim.event_id).claims += 1;
    matchedMediaTotal += claim.matched_media_ids.length;
  }

  for (const payment of paymentWindows.current) {
    if (!payment.event_id) continue;
    const bucket = ensureEventBucket(payment.event_id);
    bucket.paidDownloads += 1;
    bucket.revenue += payment.amount;
  }

  const scheduledInWindowIds = new Set(eventWindows.current.map((e) => e.id));
  const eventPerformance: OrganizerEventPerformanceRow[] = [];

  for (const event of scopedEvents) {
    const bucket = perEvent.get(event.id);
    const hasActivity = bucket !== undefined;
    if (range !== 'all' && !hasActivity && !scheduledInWindowIds.has(event.id)) {
      continue;
    }

    const qrScans = bucket?.qrScans ?? 0;
    const eventUploadScans = bucket?.uploadQrScans ?? 0;
    const eventFindScans = bucket?.findPhotosQrScans ?? 0;
    const photos = bucket?.photos ?? 0;
    const claims = bucket?.claims ?? 0;
    const paidDownloads = bucket?.paidDownloads ?? 0;
    const revenue = roundCurrency(bucket?.revenue ?? 0);
    const claimConversionPct =
      claims > 0 ? roundOneDecimal((paidDownloads / claims) * 100) : null;

    eventPerformance.push({
      id: event.id,
      name: event.name,
      date: event.date,
      status: event.status,
      qrScans,
      uploadQrScans: eventUploadScans,
      findPhotosQrScans: eventFindScans,
      photos,
      claims,
      paidDownloads,
      claimConversionPct,
      revenue,
    });
  }

  eventPerformance.sort((a, b) => {
    if (b.revenue !== a.revenue) return b.revenue - a.revenue;
    const activityA = a.qrScans + a.photos + a.claims + a.paidDownloads;
    const activityB = b.qrScans + b.photos + b.claims + b.paidDownloads;
    if (activityB !== activityA) return activityB - activityA;
    const dateA = new Date(a.date).getTime();
    const dateB = new Date(b.date).getTime();
    return (Number.isNaN(dateB) ? 0 : dateB) - (Number.isNaN(dateA) ? 0 : dateA);
  });

  const funnel = computeFunnelMetrics({
    qrScans: currentQrScans,
    uploadQrScans,
    findPhotosQrScans,
    uploads: currentUploads,
    claims: currentClaims,
    matchedMediaTotal,
    paidDownloads: currentPaidDownloads,
    revenue: currentRevenue,
  });

  const timeSeries = buildActivityTimeSeriesData(
    {
      scans: input.scans.map((s) => ({ scannedAt: s.scanned_at })),
      uploads: input.uploads.map((u) => ({ createdAt: u.created_at })),
      claims: input.claims.map((c) => ({ createdAt: c.created_at })),
      payments: succeededPayments.map((p) => ({
        createdAt: p.created_at,
        amount: p.amount,
      })),
      earliestDate: findEarliestEventDate(scopedEvents),
    },
    range,
    now
  );

  return {
    range,
    eventId: input.eventId,
    hasScanSourceBreakdown: input.hasScanSourceBreakdown,
    generatedAt: now.toISOString(),
    events: [...input.allEvents],
    summary: {
      revenue: buildMetric(currentRevenue, previousRevenue),
      qrScans: buildMetric(currentQrScans, previousQrScans),
      uploads: buildMetric(currentUploads, previousUploads),
      claims: buildMetric(currentClaims, previousClaims),
      paidDownloads: buildMetric(currentPaidDownloads, previousPaidDownloads),
    },
    funnel,
    timeSeries,
    eventPerformance,
  };
}

export interface FetchOrganizerAnalyticsOptions {
  range: AnalyticsTimeRange;
  eventId?: string | null;
  now?: Date;
}

export type FetchOrganizerAnalyticsResult =
  | { foundEvent: true; data: OrganizerAnalyticsResponse }
  | { foundEvent: false };

/**
 * Loads owned events and bounded activity rows using the caller's RLS-scoped Supabase client,
 * then aggregates KPIs, funnel metrics, time series, and per-event performance.
 */
export async function fetchOrganizerAnalytics(
  organizerId: string,
  options: FetchOrganizerAnalyticsOptions,
  client: SupabaseClient<Database>
): Promise<FetchOrganizerAnalyticsResult> {
  const now = options.now ?? new Date();
  const requestedEventId = options.eventId ?? null;
  const allEvents = await fetchOwnedEventsForAnalytics(organizerId, client);

  if (requestedEventId && !allEvents.some((event) => event.id === requestedEventId)) {
    return { foundEvent: false };
  }

  const scopedEvents = requestedEventId
    ? allEvents.filter((event) => event.id === requestedEventId)
    : allEvents;
  const eventIds = scopedEvents.map((event) => event.id);

  if (eventIds.length === 0) {
    return {
      foundEvent: true,
      data: aggregateOrganizerAnalytics({
        allEvents,
        scopedEvents: [],
        eventId: requestedEventId,
        range: options.range,
        hasScanSourceBreakdown: true,
        scans: [],
        uploads: [],
        claims: [],
        payments: [],
        now,
      }),
    };
  }

  const bounds = getTimeRangeBounds(options.range, now);
  const prevStartIso =
    bounds.prevStartMs !== null ? new Date(bounds.prevStartMs).toISOString() : null;

  const [scanResult, uploads, claims, payments] = await Promise.all([
    fetchQrScanRows(eventIds, prevStartIso, client),
    fetchUploadTimestampRows(eventIds, prevStartIso, client),
    fetchClaimActivityRows(eventIds, prevStartIso, client),
    fetchPaymentActivityRows(eventIds, prevStartIso, client),
  ]);

  return {
    foundEvent: true,
    data: aggregateOrganizerAnalytics({
      allEvents,
      scopedEvents,
      eventId: requestedEventId,
      range: options.range,
      hasScanSourceBreakdown: scanResult.hasScanSourceBreakdown,
      scans: scanResult.rows,
      uploads,
      claims,
      payments,
      now,
    }),
  };
}
