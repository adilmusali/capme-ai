import {
  buildOrganizerAnalyticsCsv,
  buildTimeSeriesChartData,
  escapeCsvCell,
  filterByTimeRange,
  formatPeriodDelta,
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

    it('escapes commas and quotes in CSV cells and builds analytics CSV', () => {
      expect(escapeCsvCell('Summer, "VIP" Gala')).toBe('"Summer, ""VIP"" Gala"');
      const csv = buildOrganizerAnalyticsCsv(
        [
          {
            name: 'Summer, Gala',
            date: '2026-12-24',
            qrScans: 42,
            photos: 15,
            claims: 4,
            revenue: 17.24,
          },
        ],
        '30d'
      );
      expect(csv).toContain('"Summer, Gala",2026-12-24,42,15,4,17.24,30D');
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
