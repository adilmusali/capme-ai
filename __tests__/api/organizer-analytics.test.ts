import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase';
import { GET as organizerAnalyticsGet } from '@/app/api/organizer/analytics/route';
import { requireRole } from '@/lib/api-auth';
import {
  fetchAllPagedRows,
  fetchOrganizerAnalytics,
} from '@/lib/organizer-analytics-api';

jest.mock('@/lib/api-auth', () => ({
  requireRole: jest.fn(),
}));

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const EVENT_PAST_ID = '33333333-3333-4333-8333-333333333333';
const EVENT_RECENT_ID = '44444444-4444-4444-8444-444444444444';
const OTHER_EVENT_ID = '55555555-5555-4555-8555-555555555555';

interface MockDbTables {
  events: { id: string; name: string; date: string; status: string; organizer_id: string }[];
  qr_scan_events: { event_id: string; scanned_at: string; source?: string }[];
  uploads: { event_id: string; created_at: string }[];
  claims: {
    event_id: string;
    payment_status: string;
    matched_media_ids: string[];
    created_at: string;
  }[];
  payments: {
    event_id: string | null;
    amount: number;
    status: string;
    created_at: string;
  }[];
}

interface MockClientOptions {
  missingScanSourceColumn?: boolean;
}

/**
 * Builds a minimal in-memory Supabase query mock supporting eq, in, gte, order, and range
 * so fetchOrganizerAnalytics and GET /api/organizer/analytics can be tested end-to-end.
 */
function createMockSupabaseClient(
  tables: MockDbTables,
  options: MockClientOptions = {}
): SupabaseClient<Database> {
  return {
    from: (table: keyof MockDbTables) => {
      let selectedCols = '*';
      let eqFilter: { col: string; val: unknown } | null = null;
      let inFilter: { col: string; vals: unknown[] } | null = null;
      let gteFilter: { col: string; val: string } | null = null;

      const builder = {
        select(cols: string) {
          selectedCols = cols;
          return builder;
        },
        eq(col: string, val: unknown) {
          eqFilter = { col, val };
          return builder;
        },
        in(col: string, vals: unknown[]) {
          inFilter = { col, vals };
          return builder;
        },
        gte(col: string, val: string) {
          gteFilter = { col, val };
          return builder;
        },
        order() {
          return builder;
        },
        range(from: number, to: number) {
          if (
            table === 'qr_scan_events' &&
            options.missingScanSourceColumn &&
            selectedCols.includes('source')
          ) {
            return Promise.resolve({
              data: null,
              error: {
                code: '42703',
                message: 'column qr_scan_events.source does not exist',
              },
            });
          }

          let rows = [...(tables[table] as Record<string, unknown>[])];
          if (eqFilter) {
            const { col, val } = eqFilter;
            rows = rows.filter((row) => row[col] === val);
          }
          if (inFilter) {
            const { col, vals } = inFilter;
            rows = rows.filter((row) => vals.includes(row[col]));
          }
          if (gteFilter) {
            const { col, val } = gteFilter;
            const threshold = new Date(val).getTime();
            rows = rows.filter((row) => {
              const raw = row[col];
              if (typeof raw !== 'string') return false;
              return new Date(raw).getTime() >= threshold;
            });
          }

          return Promise.resolve({
            data: rows.slice(from, to + 1),
            error: null,
          });
        },
      };

      return builder;
    },
  } as unknown as SupabaseClient<Database>;
}

function mockOrganizerAuth(supabase: SupabaseClient<Database>, userId = ORG_ID) {
  (requireRole as jest.Mock).mockResolvedValue({
    ok: true,
    ctx: {
      user: { id: userId },
      profile: { id: userId, role: 'organizer', status: 'active', email: 'org@test.com' },
      supabase,
    },
  });
}

describe('GET /api/organizer/analytics and organizer analytics loaders', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 401/403 when requireRole rejects unauthenticated or unauthorized callers', async () => {
    (requireRole as jest.Mock).mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    });
    const unauthRes = await organizerAnalyticsGet(
      new NextRequest('http://localhost:3000/api/organizer/analytics')
    );
    expect(unauthRes.status).toBe(401);

    (requireRole as jest.Mock).mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    });
    const forbiddenRes = await organizerAnalyticsGet(
      new NextRequest('http://localhost:3000/api/organizer/analytics')
    );
    expect(forbiddenRes.status).toBe(403);
  });

  it('rejects invalid range and malformed eventId with 400, and unowned eventId with 404', async () => {
    const db = createMockSupabaseClient({
      events: [
        {
          id: EVENT_RECENT_ID,
          name: 'Gala',
          date: '2026-12-28',
          status: 'active',
          organizer_id: ORG_ID,
        },
      ],
      qr_scan_events: [],
      uploads: [],
      claims: [],
      payments: [],
    });
    mockOrganizerAuth(db);

    const badRangeRes = await organizerAnalyticsGet(
      new NextRequest('http://localhost:3000/api/organizer/analytics?range=999d')
    );
    expect(badRangeRes.status).toBe(400);

    const badEventRes = await organizerAnalyticsGet(
      new NextRequest('http://localhost:3000/api/organizer/analytics?eventId=not-a-uuid')
    );
    expect(badEventRes.status).toBe(400);

    const unownedEventRes = await organizerAnalyticsGet(
      new NextRequest(`http://localhost:3000/api/organizer/analytics?eventId=${OTHER_EVENT_ID}`)
    );
    expect(unownedEventRes.status).toBe(404);
  });

  it('aggregates activity timestamps accurately, excludes refunded/failed payments, and includes past events with recent activity', async () => {
    const now = new Date('2026-12-30T12:00:00Z');
    const db = createMockSupabaseClient({
      events: [
        {
          id: EVENT_PAST_ID,
          name: 'Wedding Two Weeks Ago',
          date: '2026-12-10',
          status: 'completed',
          organizer_id: ORG_ID,
        },
        {
          id: EVENT_RECENT_ID,
          name: 'New Year Prep',
          date: '2026-12-29',
          status: 'active',
          organizer_id: ORG_ID,
        },
      ],
      qr_scan_events: [
        { event_id: EVENT_PAST_ID, scanned_at: '2026-12-29T10:00:00Z', source: 'find_photos' },
        { event_id: EVENT_PAST_ID, scanned_at: '2026-12-28T10:00:00Z', source: 'upload' },
        // Previous 7-day window scan
        { event_id: EVENT_PAST_ID, scanned_at: '2026-12-20T10:00:00Z', source: 'upload' },
      ],
      uploads: [
        { event_id: EVENT_PAST_ID, created_at: '2026-12-29T09:00:00Z' },
        { event_id: EVENT_PAST_ID, created_at: '2026-12-29T09:05:00Z' },
        { event_id: EVENT_RECENT_ID, created_at: '2026-12-29T11:00:00Z' },
      ],
      claims: [
        {
          event_id: EVENT_PAST_ID,
          payment_status: 'paid',
          matched_media_ids: ['m1', 'm2', 'm3'],
          created_at: '2026-12-29T12:00:00Z',
        },
        {
          event_id: EVENT_PAST_ID,
          payment_status: 'pending',
          matched_media_ids: ['m1'],
          created_at: '2026-12-29T13:00:00Z',
        },
      ],
      payments: [
        {
          event_id: EVENT_PAST_ID,
          amount: 4.31,
          status: 'succeeded',
          created_at: '2026-12-29T12:05:00Z',
        },
        // Should be excluded from active revenue and paid downloads
        {
          event_id: EVENT_PAST_ID,
          amount: 4.31,
          status: 'refunded',
          created_at: '2026-12-29T12:10:00Z',
        },
        {
          event_id: EVENT_PAST_ID,
          amount: 4.31,
          status: 'failed',
          created_at: '2026-12-29T12:15:00Z',
        },
      ],
    });

    const result = await fetchOrganizerAnalytics(ORG_ID, { range: '7d', now }, db);
    expect(result.foundEvent).toBe(true);
    if (!result.foundEvent) return;

    const { data } = result;
    expect(data.hasScanSourceBreakdown).toBe(true);
    expect(data.summary.qrScans.value).toBe(2);
    expect(data.summary.qrScans.previousValue).toBe(1);
    expect(data.summary.qrScans.delta).toEqual({ label: '+100%', changeType: 'positive' });
    expect(data.summary.uploads.value).toBe(3);
    expect(data.summary.claims.value).toBe(2);
    expect(data.summary.paidDownloads.value).toBe(1);
    expect(data.summary.revenue.value).toBe(4.31);

    expect(data.funnel.uploadQrScans).toBe(1);
    expect(data.funnel.findPhotosQrScans).toBe(1);
    expect(data.funnel.claimToPaidPct).toBe(50);
    expect(data.funnel.scanToPaidPct).toBe(50);
    expect(data.funnel.avgMatchesPerClaim).toBe(2);

    // Past-dated event surfaces in 7D because it received recent scans, uploads, claims, and payment
    const pastEventRow = data.eventPerformance.find((e) => e.id === EVENT_PAST_ID);
    expect(pastEventRow).toBeDefined();
    expect(pastEventRow?.qrScans).toBe(2);
    expect(pastEventRow?.photos).toBe(2);
    expect(pastEventRow?.claims).toBe(2);
    expect(pastEventRow?.paidDownloads).toBe(1);
    expect(pastEventRow?.claimConversionPct).toBe(50);
    expect(pastEventRow?.revenue).toBe(4.31);
  });

  it('paginates across more than 1,000 rows without silent truncation', async () => {
    const totalRows = 1250;
    const allItems = Array.from({ length: totalRows }, (_, i) => ({ id: i }));
    const fetchPage = jest.fn(async (from: number, to: number) => ({
      data: allItems.slice(from, to + 1),
      error: null,
    }));

    const rows = await fetchAllPagedRows(fetchPage, 1000);
    expect(rows).toHaveLength(totalRows);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage).toHaveBeenNthCalledWith(1, 0, 999);
    expect(fetchPage).toHaveBeenNthCalledWith(2, 1000, 1999);
  });

  it('gracefully falls back when qr_scan_events.source column is missing (42703) and sets no-store header on route', async () => {
    const now = new Date('2026-12-30T12:00:00Z');
    const db = createMockSupabaseClient(
      {
        events: [
          {
            id: EVENT_RECENT_ID,
            name: 'Launch Party',
            date: '2026-12-29',
            status: 'active',
            organizer_id: ORG_ID,
          },
        ],
        qr_scan_events: [
          { event_id: EVENT_RECENT_ID, scanned_at: '2026-12-29T10:00:00Z' },
        ],
        uploads: [],
        claims: [],
        payments: [],
      },
      { missingScanSourceColumn: true }
    );

    const directResult = await fetchOrganizerAnalytics(ORG_ID, { range: '30d', now }, db);
    expect(directResult.foundEvent).toBe(true);
    if (directResult.foundEvent) {
      expect(directResult.data.hasScanSourceBreakdown).toBe(false);
      expect(directResult.data.summary.qrScans.value).toBe(1);
    }

    mockOrganizerAuth(db);
    const res = await organizerAnalyticsGet(
      new NextRequest('http://localhost:3000/api/organizer/analytics?range=all')
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body.hasScanSourceBreakdown).toBe(false);
    expect(body.summary.qrScans.value).toBe(1);
  });
});
