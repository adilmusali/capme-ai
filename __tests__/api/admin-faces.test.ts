import { NextRequest, NextResponse } from 'next/server';
import { GET as getAdminFaces } from '@/app/api/admin/faces/route';
import { POST as postReindexFaces } from '@/app/api/admin/faces/reindex/route';
import { requireRole } from '@/lib/api-auth';
import { isFaceMatchingConfigured } from '@/lib/face-matching';
import { inngest } from '@/lib/inngest/client';
import { resetRateLimitStore } from '@/lib/rate-limit';
import { signOriginalUploadUrls } from '@/lib/storage-urls';

jest.mock('@/lib/storage-urls', () => ({
  resolveUploadStoragePath: jest.requireActual('@/lib/storage-urls').resolveUploadStoragePath,
  signOriginalUploadUrls: jest.fn(),
}));

jest.mock('@/lib/api-auth', () => ({
  requireRole: jest.fn(),
}));

jest.mock('@/lib/face-matching', () => ({
  isFaceMatchingConfigured: jest.fn(),
}));

jest.mock('@/lib/inngest/client', () => ({
  inngest: { send: jest.fn().mockResolvedValue(undefined) },
  facesReindexRequestedEvent: {
    create: jest.fn((data: unknown) => ({ name: 'capme/faces.reindex.requested', data })),
  },
}));

const EVENT_ID = '55555555-5555-4555-8555-555555555555';
const UPLOAD_ID = '66666666-6666-4666-8666-666666666666';
const FACE_ROW_ID = '77777777-7777-4777-8777-777777777777';
const ADMIN_ID = '88888888-8888-4888-8888-888888888888';

interface MockChain {
  order: jest.Mock<MockChain>;
  range: jest.Mock<MockChain>;
  eq: jest.Mock<MockChain>;
  in: jest.Mock<MockChain>;
  then: (resolve: (val: unknown) => void) => void;
}

function createMockChain(result: unknown): MockChain {
  const chain: MockChain = {
    order: jest.fn(() => chain),
    range: jest.fn(() => chain),
    eq: jest.fn(() => chain),
    in: jest.fn(() => chain),
    then: (resolve: (val: unknown) => void) => resolve(result),
  };
  return chain;
}

describe('admin faces API routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetRateLimitStore();
  });

  describe('GET /api/admin/faces', () => {
    it('blocks unauthorized and non-admin callers with 401/403', async () => {
      (requireRole as jest.Mock).mockResolvedValueOnce({
        ok: false,
        response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      });
      const unauth = await getAdminFaces(new NextRequest('http://localhost:3000/api/admin/faces'));
      expect(unauth.status).toBe(401);

      (requireRole as jest.Mock).mockResolvedValueOnce({
        ok: false,
        response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
      });
      const forbidden = await getAdminFaces(
        new NextRequest('http://localhost:3000/api/admin/faces')
      );
      expect(forbidden.status).toBe(403);
    });

    it('rejects invalid query parameters with 400', async () => {
      (requireRole as jest.Mock).mockResolvedValue({
        ok: true,
        ctx: {
          user: { id: ADMIN_ID },
          profile: { id: ADMIN_ID, role: 'admin', status: 'active', email: 'admin@test.com' },
          supabase: {},
        },
      });

      const badEventRes = await getAdminFaces(
        new NextRequest('http://localhost:3000/api/admin/faces?eventId=not-a-uuid')
      );
      expect(badEventRes.status).toBe(400);

      const badLimitRes = await getAdminFaces(
        new NextRequest('http://localhost:3000/api/admin/faces?limit=500')
      );
      expect(badLimitRes.status).toBe(400);
    });

    it('returns paginated mapped faces and pipeline counts using the caller RLS client', async () => {
      (isFaceMatchingConfigured as jest.Mock).mockReturnValue(true);
      (signOriginalUploadUrls as jest.Mock).mockResolvedValue(
        new Map([
          [
            'gala-photo.jpg',
            'https://signed.test/event-uploads/gala-photo.jpg?token=abc',
          ],
        ])
      );

      let facesSelectCalls = 0;
      let uploadsSelectCalls = 0;

      const supabaseMock = {
        from: jest.fn((table: string) => {
          if (table === 'faces') {
            facesSelectCalls += 1;
            const callIndex = facesSelectCalls;
            if (callIndex === 1) {
              const chain = createMockChain({
                data: [
                  {
                    id: FACE_ROW_ID,
                    event_id: EVENT_ID,
                    upload_id: UPLOAD_ID,
                    rekognition_collection_id: `capme-event-${EVENT_ID}`,
                    rekognition_face_id: 'rk-face-1',
                    rekognition_image_id: 'rk-img-1',
                    bounding_box: { width: 0.25, height: 0.35, left: 0.1, top: 0.2 },
                    confidence: 99.812,
                    created_at: '2026-12-28T10:00:00Z',
                    uploads: {
                      file_url: 'https://cdn.example.com/storage/event-uploads/gala-photo.jpg',
                      file_type: 'image',
                      indexing_status: 'indexed',
                    },
                    events: { name: 'Winter Gala' },
                  },
                ],
                count: 3,
                error: null,
              });
              return { select: jest.fn(() => chain) };
            }
            const countChain = createMockChain({ count: 14, error: null });
            return { select: jest.fn(() => countChain) };
          }

          uploadsSelectCalls += 1;
          const counts = [6, 2, 1];
          const countVal = counts[uploadsSelectCalls - 1] ?? 0;
          const uploadChain = createMockChain({ count: countVal, error: null });
          return { select: jest.fn(() => uploadChain) };
        }),
      };

      (requireRole as jest.Mock).mockResolvedValue({
        ok: true,
        ctx: {
          user: { id: ADMIN_ID },
          profile: { id: ADMIN_ID, role: 'admin', status: 'active', email: 'admin@test.com' },
          supabase: supabaseMock,
        },
      });

      const res = await getAdminFaces(
        new NextRequest(
          `http://localhost:3000/api/admin/faces?eventId=${EVENT_ID}&limit=1&offset=0`
        )
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.providerConfigured).toBe(true);
      expect(body.pagination).toEqual({
        limit: 1,
        offset: 0,
        total: 3,
        hasMore: true,
      });
      expect(body.summary).toEqual({
        totalFaces: 14,
        indexedMediaCount: 6,
        pendingMediaCount: 2,
        failedMediaCount: 1,
      });
      expect(body.faces).toEqual([
        {
          id: FACE_ROW_ID,
          eventId: EVENT_ID,
          eventName: 'Winter Gala',
          uploadId: UPLOAD_ID,
          mediaUrl: 'https://signed.test/event-uploads/gala-photo.jpg?token=abc',
          mediaFilename: 'gala-photo.jpg',
          rekognitionCollectionId: `capme-event-${EVENT_ID}`,
          rekognitionFaceId: 'rk-face-1',
          rekognitionImageId: 'rk-img-1',
          boundingBox: { width: 0.25, height: 0.35, left: 0.1, top: 0.2 },
          confidence: 99.812,
          createdAt: '2026-12-28T10:00:00Z',
        },
      ]);
    });
  });

  describe('POST /api/admin/faces/reindex', () => {
    it('rejects non-admin callers and invalid eventId payloads', async () => {
      (requireRole as jest.Mock).mockResolvedValueOnce({
        ok: false,
        response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
      });
      const forbidden = await postReindexFaces(
        new NextRequest('http://localhost:3000/api/admin/faces/reindex', { method: 'POST' })
      );
      expect(forbidden.status).toBe(403);

      (requireRole as jest.Mock).mockResolvedValueOnce({
        ok: true,
        ctx: {
          user: { id: ADMIN_ID },
          profile: { id: ADMIN_ID, role: 'admin', status: 'active', email: 'admin@test.com' },
          supabase: {},
        },
      });
      const invalid = await postReindexFaces(
        new NextRequest('http://localhost:3000/api/admin/faces/reindex', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventId: 'bad-id' }),
        })
      );
      expect(invalid.status).toBe(400);
    });

    it('returns queued 0 without calling Inngest when no eligible uploads exist', async () => {
      const chain = createMockChain({ count: 0, error: null });
      (requireRole as jest.Mock).mockResolvedValue({
        ok: true,
        ctx: {
          user: { id: ADMIN_ID },
          profile: { id: ADMIN_ID, role: 'admin', status: 'active', email: 'admin@test.com' },
          supabase: { from: jest.fn(() => ({ select: jest.fn(() => chain) })) },
        },
      });

      const res = await postReindexFaces(
        new NextRequest('http://localhost:3000/api/admin/faces/reindex', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventId: 'all', includeFailed: false }),
        })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body).toEqual({
        queued: 0,
        eventId: null,
        includeFailed: false,
        dispatched: false,
      });
      expect(inngest.send).not.toHaveBeenCalled();
    });

    it('dispatches capme/faces.reindex.requested and returns 202 when uploads are pending', async () => {
      const chain = createMockChain({ count: 5, error: null });
      (requireRole as jest.Mock).mockResolvedValue({
        ok: true,
        ctx: {
          user: { id: ADMIN_ID },
          profile: { id: ADMIN_ID, role: 'admin', status: 'active', email: 'admin@test.com' },
          supabase: { from: jest.fn(() => ({ select: jest.fn(() => chain) })) },
        },
      });

      const res = await postReindexFaces(
        new NextRequest('http://localhost:3000/api/admin/faces/reindex', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventId: EVENT_ID, includeFailed: true }),
        })
      );
      const body = await res.json();

      expect(res.status).toBe(202);
      expect(body).toEqual({
        queued: 5,
        eventId: EVENT_ID,
        includeFailed: true,
        dispatched: true,
      });
      expect(inngest.send).toHaveBeenCalledWith({
        name: 'capme/faces.reindex.requested',
        data: { eventId: EVENT_ID, includeFailed: true },
      });
    });

    it('returns 502 when Inngest dispatch fails', async () => {
      const chain = createMockChain({ count: 3, error: null });
      (requireRole as jest.Mock).mockResolvedValue({
        ok: true,
        ctx: {
          user: { id: ADMIN_ID },
          profile: { id: ADMIN_ID, role: 'admin', status: 'active', email: 'admin@test.com' },
          supabase: { from: jest.fn(() => ({ select: jest.fn(() => chain) })) },
        },
      });
      (inngest.send as jest.Mock).mockRejectedValueOnce(new Error('inngest offline'));

      const res = await postReindexFaces(
        new NextRequest('http://localhost:3000/api/admin/faces/reindex', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        })
      );
      expect(res.status).toBe(502);
    });
  });
});
