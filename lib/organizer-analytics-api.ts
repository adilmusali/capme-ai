import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase';
import type { Event, OrganizerEventOption, QrScanSource } from '@/lib/types';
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
