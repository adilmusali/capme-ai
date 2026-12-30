import {
  ANALYTICS_TIME_RANGES,
  buildActivityTimeSeriesData,
  buildOrganizerAnalyticsCsv,
  buildTimeSeriesChartData,
  computeFunnelMetrics,
  escapeCsvCell,
  filterByTimeRange,
  formatPeriodDelta,
  getTimeRangeBounds,
  getTimeRangeDescription,
} from '@/lib/analytics';
import {
  COLLECTION_PRICE_CENTS,
  PROCESSING_FEE_CENTS,
  TOTAL_CHECKOUT_CENTS,
  formatCents,
  resolveMediaCounts,
} from '@/lib/pricing';
import { getFindPhotosUrl, getUploadUrl } from '@/lib/upload-links';
import { createZipArchive } from '@/lib/zip';

describe('analytics, pricing, ZIP, and link helpers', () => {
  describe('analytics time ranges and CSV export', () => {
    const fixedNow = new Date('2026-12-27T12:00:00Z');
    const items = [
      { id: 'recent', date: '2026-12-24T10:00:00Z', revenue: 20, uploads: 5 },
      { id: 'prev-week', date: '2026-12-16T10:00:00Z', revenue: 10, uploads: 3 },
      { id: 'old', date: '2026-06-01T10:00:00Z', revenue: 50, uploads: 12 },
    ];

    it('exposes the All time range option with null lookback bounds', () => {
      expect(ANALYTICS_TIME_RANGES.map((r) => r.value)).toEqual(['7d', '30d', '90d', '1y', 'all']);
      expect(getTimeRangeDescription('all')).toBe('All time');
      expect(getTimeRangeBounds('all', fixedNow)).toEqual({
        startMs: null,
        endMs: fixedNow.getTime(),
        prevStartMs: null,
      });

      const allResult = filterByTimeRange(items, (i) => i.date, 'all', fixedNow);
      expect(allResult.current).toHaveLength(3);
      expect(allResult.previous).toEqual([]);
    });

    it('partitions items into current and previous lookback windows', () => {
      const result = filterByTimeRange(items, (i) => i.date, '7d', fixedNow);
      expect(result.current.map((i) => i.id)).toEqual(['recent']);
      expect(result.previous.map((i) => i.id)).toEqual(['prev-week']);
    });

    it('formats period-over-period percentage deltas cleanly', () => {
      expect(formatPeriodDelta(20, 10)).toEqual({ label: '+100%', changeType: 'positive' });
      expect(formatPeriodDelta(5, 10)).toEqual({ label: '-50%', changeType: 'negative' });
      expect(formatPeriodDelta(0, 0)).toEqual({ label: '', changeType: 'positive' });
    });

    it('builds bucketed time-series points for 7d and 1y ranges', () => {
      const weekSeries = buildTimeSeriesChartData(items, '7d', fixedNow);
      expect(weekSeries).toHaveLength(7);
      expect(weekSeries.reduce((s, p) => s + p.uploads, 0)).toBe(5);

      const yearSeries = buildTimeSeriesChartData(items, '1y', fixedNow);
      expect(yearSeries).toHaveLength(12);
      expect(yearSeries.reduce((s, p) => s + p.uploads, 0)).toBe(20);
    });

    it('buckets real activity timestamps across 7d, 30d, 90d, 1y, and all ranges', () => {
      const activity = {
        scans: [
          { scannedAt: '2026-12-26T10:00:00Z' },
          { scannedAt: '2026-12-10T10:00:00Z' },
          { scannedAt: '2024-03-15T10:00:00Z' },
        ],
        uploads: [
          { createdAt: '2026-12-25T10:00:00Z' },
          { createdAt: '2026-10-15T10:00:00Z' },
        ],
        claims: [
          { createdAt: '2026-12-26T15:00:00Z' },
          { createdAt: '2026-06-01T12:00:00Z' },
        ],
        payments: [
          { createdAt: '2026-12-26T16:00:00Z', amount: 4.31 },
          { createdAt: '2024-03-16T12:00:00Z', amount: 8.62 },
        ],
      };

      const week = buildActivityTimeSeriesData(activity, '7d', fixedNow);
      expect(week).toHaveLength(7);
      expect(week.reduce((s, p) => s + p.qrScans, 0)).toBe(1);
      expect(week.reduce((s, p) => s + p.uploads, 0)).toBe(1);
      expect(week.reduce((s, p) => s + p.claims, 0)).toBe(1);
      expect(week.reduce((s, p) => s + p.paidDownloads, 0)).toBe(1);
      expect(week.reduce((s, p) => s + p.revenue, 0)).toBeCloseTo(4.31, 2);

      const month = buildActivityTimeSeriesData(activity, '30d', fixedNow);
      expect(month).toHaveLength(10);
      expect(month.reduce((s, p) => s + p.qrScans, 0)).toBe(2);

      const quarter = buildActivityTimeSeriesData(activity, '90d', fixedNow);
      expect(quarter).toHaveLength(10);
      expect(quarter.reduce((s, p) => s + p.uploads, 0)).toBe(2);

      const year = buildActivityTimeSeriesData(activity, '1y', fixedNow);
      expect(year).toHaveLength(12);
      expect(year.reduce((s, p) => s + p.claims, 0)).toBe(2);
      expect(year.reduce((s, p) => s + p.revenue, 0)).toBeCloseTo(4.31, 2);

      const all = buildActivityTimeSeriesData(activity, 'all', fixedNow);
      expect(all).toHaveLength(12);
      expect(all.reduce((s, p) => s + p.qrScans, 0)).toBe(3);
      expect(all.reduce((s, p) => s + p.revenue, 0)).toBeCloseTo(12.93, 2);
      expect(all[0].name).toMatch(/24$/);
    });

    it('computes funnel metrics safely with zero scans, multi-photo uploads, and conversion rates', () => {
      const zeroScans = computeFunnelMetrics({
        qrScans: 0,
        uploadQrScans: 0,
        findPhotosQrScans: 0,
        uploads: 12,
        claims: 0,
        matchedMediaTotal: 0,
        paidDownloads: 0,
        revenue: 0,
      });
      expect(zeroScans.uploadsProgressPct).toBe(100);
      expect(zeroScans.uploadsSubtext).toBe('Organizer & guest uploads');
      expect(zeroScans.claimsSubtext).toBe('No claims yet');
      expect(zeroScans.paidSubtext).toBe('No paid downloads yet');
      expect(zeroScans.scanToClaimPct).toBeNull();
      expect(zeroScans.claimToPaidPct).toBeNull();
      expect(zeroScans.averageOrderValue).toBe(0);

      const multiUpload = computeFunnelMetrics({
        qrScans: 10,
        uploadQrScans: 6,
        findPhotosQrScans: 4,
        uploads: 25,
        claims: 4,
        matchedMediaTotal: 14,
        paidDownloads: 2,
        revenue: 8.62,
      });
      expect(multiUpload.uploadsProgressPct).toBe(100);
      expect(multiUpload.avgPhotosPerScan).toBe(2.5);
      expect(multiUpload.uploadsSubtext).toBe('2.5 files / scan');
      expect(multiUpload.claimsProgressPct).toBe(40);
      expect(multiUpload.scanToClaimPct).toBe(40);
      expect(multiUpload.avgMatchesPerClaim).toBe(3.5);
      expect(multiUpload.claimsSubtext).toBe('40% of scans · 3.5 avg matches');
      expect(multiUpload.paidProgressPct).toBe(50);
      expect(multiUpload.claimToPaidPct).toBe(50);
      expect(multiUpload.scanToPaidPct).toBe(20);
      expect(multiUpload.paidSubtext).toBe('50% of claims');
      expect(multiUpload.averageOrderValue).toBe(4.31);
    });

    it('escapes commas, quotes, and formula-injection prefixes while preserving negative numbers', () => {
      expect(escapeCsvCell('Summer, "VIP" Gala')).toBe('"Summer, ""VIP"" Gala"');
      expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
      expect(escapeCsvCell('+cmd|calc')).toBe("'+cmd|calc");
      expect(escapeCsvCell('@evil')).toBe("'@evil");
      expect(escapeCsvCell('-formula')).toBe("'-formula");
      expect(escapeCsvCell('-12.50')).toBe('-12.50');
      expect(escapeCsvCell(-12.5)).toBe('-12.5');
    });

    it('builds UTF-8 BOM analytics CSV with conversion columns and TOTAL summary row', () => {
      const csv = buildOrganizerAnalyticsCsv(
        [
          {
            name: 'Summer, Gala',
            date: '2026-12-24',
            status: 'active',
            qrScans: 40,
            photos: 15,
            claims: 4,
            paidDownloads: 2,
            claimConversionPct: 50,
            revenue: 8.62,
          },
          {
            name: 'Winter Meet',
            date: '2026-12-20',
            status: 'completed',
            qrScans: 10,
            photos: 5,
            claims: 1,
            paidDownloads: 0,
            claimConversionPct: 0,
            revenue: 0,
          },
        ],
        '30d'
      );

      expect(csv.startsWith('\uFEFF')).toBe(true);
      expect(csv).toContain(
        'Event,Date,Status,QR Scans,Photos Uploaded,Photo Claims,Paid Downloads,Claim Conversion (%),Revenue (USD),Range'
      );
      expect(csv).toContain('"Summer, Gala",2026-12-24,active,40,15,4,2,50.0,8.62,30D');
      expect(csv).toContain('TOTAL,,,50,20,5,2,40.0,8.62,30D');
    });
  });

  describe('pricing and media counts', () => {
    it('keeps shared checkout totals consistent', () => {
      expect(TOTAL_CHECKOUT_CENTS).toBe(COLLECTION_PRICE_CENTS + PROCESSING_FEE_CENTS);
      expect(formatCents(TOTAL_CHECKOUT_CENTS)).toBe('$4.31');
    });

    it('always resolves photo and video counts that sum to matchCount', () => {
      expect(resolveMediaCounts(8, 6, 2)).toEqual({ photoCount: 6, videoCount: 2 });
      expect(resolveMediaCounts(8, 5)).toEqual({ photoCount: 5, videoCount: 3 });
      expect(resolveMediaCounts(8)).toEqual({ photoCount: 8, videoCount: 0 });
      expect(resolveMediaCounts(8, 6, 1)).toEqual({ photoCount: 6, videoCount: 2 });
    });
  });

  describe('QR URL builders and ZIP archive', () => {
    it('builds encoded upload and find-photos URLs', () => {
      const eventId = '550e8400-e29b-41d4-a716-446655440000';
      expect(getUploadUrl(eventId)).toContain(`/upload/${eventId}`);
      expect(getFindPhotosUrl(eventId)).toContain(`/find-photos?event=${eventId}`);
    });

    it('creates a valid store-mode ZIP archive with deduplicated filenames', () => {
      const zip = createZipArchive([
        { name: 'photo.jpg', data: new Uint8Array([1, 2, 3, 4]) },
        { name: 'photo.jpg', data: new Uint8Array([5, 6, 7, 8]) },
      ]);

      // Starts with Local File Header signature PK\x03\x04
      expect(Array.from(zip.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
      // Ends with End of Central Directory record signature PK\x05\x06 at -22 bytes
      const eocdOffset = zip.length - 22;
      expect(Array.from(zip.slice(eocdOffset, eocdOffset + 4))).toEqual([0x50, 0x4b, 0x05, 0x06]);
    });
  });
});
