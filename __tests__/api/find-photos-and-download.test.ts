import { NextRequest } from 'next/server';
import { POST as searchPost } from '@/app/api/find-photos/search/route';
import { GET as claimDownloadGet } from '@/app/api/claims/[id]/download/route';
import {
  buildAndStoreClaimArchive,
  createClaimDownloadToken,
} from '@/lib/claim-fulfillment';
import { fetchPublicEventById } from '@/lib/events-api';
import { searchEventFaces } from '@/lib/face-matching';
import { signClaimArchiveDownloadUrl } from '@/lib/storage-urls';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { getStripe } from '@/lib/stripe';
import { resetRateLimitStore } from '@/lib/rate-limit';

jest.mock('@/lib/events-api', () => ({
  fetchPublicEventById: jest.fn(),
}));

jest.mock('@/lib/face-matching', () => ({
  searchEventFaces: jest.fn(),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: jest.fn(),
}));

jest.mock('@/lib/stripe', () => ({
  getStripe: jest.fn(),
}));

jest.mock('@/lib/storage-urls', () => ({
  signClaimArchiveDownloadUrl: jest.fn(),
}));

jest.mock('@/lib/inngest/client', () => ({
  inngest: { send: jest.fn().mockResolvedValue(undefined) },
  claimPaidEvent: {
    create: jest.fn((data: unknown) => ({ name: 'capme/claim.paid', data })),
  },
}));

jest.mock('@/lib/claim-fulfillment', () => ({
  ...jest.requireActual('@/lib/claim-fulfillment'),
  buildAndStoreClaimArchive: jest.fn(),
}));

const EVENT_ID = '55555555-5555-4555-8555-555555555555';
const CLAIM_ID = '66666666-6666-4666-8666-666666666666';
const MEDIA_ID_1 = '77777777-7777-4777-8777-777777777777';
const SESSION_ID = 'cs_test_abc123456789';
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

describe('find-photos search and claim ZIP download routes', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    resetRateLimitStore();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  describe('POST /api/find-photos/search', () => {
    it('rejects invalid eventId or non-image selfie uploads', async () => {
      const badForm = new FormData();
      badForm.append('eventId', 'not-a-uuid');
      badForm.append('selfie', new File([JPEG_BYTES], 'selfie.jpg', { type: 'image/jpeg' }));

      const badIdRes = await searchPost(
        new NextRequest('http://localhost:3000/api/find-photos/search', {
          method: 'POST',
          body: badForm,
        })
      );
      expect(badIdRes.status).toBe(400);

      const badFileForm = new FormData();
      badFileForm.append('eventId', EVENT_ID);
      badFileForm.append('selfie', new File(['not-an-image'], 'bad.txt', { type: 'text/plain' }));

      const badFileRes = await searchPost(
        new NextRequest('http://localhost:3000/api/find-photos/search', {
          method: 'POST',
          body: badFileForm,
        })
      );
      expect(badFileRes.status).toBe(400);
    });

    it('returns provider_unconfigured cleanly when no face provider is active', async () => {
      (fetchPublicEventById as jest.Mock).mockResolvedValue({
        id: EVENT_ID,
        name: 'Gala',
        status: 'active',
      });
      (searchEventFaces as jest.Mock).mockResolvedValue({
        status: 'provider_unconfigured',
        matches: [],
      });

      const form = new FormData();
      form.append('eventId', EVENT_ID);
      form.append('selfie', new File([JPEG_BYTES], 'selfie.jpg', { type: 'image/jpeg' }));

      const res = await searchPost(
        new NextRequest('http://localhost:3000/api/find-photos/search', {
          method: 'POST',
          body: form,
        })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.status).toBe('provider_unconfigured');
      expect(body.claimId).toBeNull();
      expect(body.matches).toEqual([]);
    });

    it('returns no_face_detected without creating a claim when no face is found in the selfie', async () => {
      (fetchPublicEventById as jest.Mock).mockResolvedValue({
        id: EVENT_ID,
        name: 'Gala',
        status: 'active',
      });
      (searchEventFaces as jest.Mock).mockResolvedValue({
        status: 'no_face_detected',
        matches: [],
      });

      const form = new FormData();
      form.append('eventId', EVENT_ID);
      form.append('selfie', new File([JPEG_BYTES], 'selfie.jpg', { type: 'image/jpeg' }));

      const res = await searchPost(
        new NextRequest('http://localhost:3000/api/find-photos/search', {
          method: 'POST',
          body: form,
        })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body).toEqual({
        status: 'no_face_detected',
        claimId: null,
        matches: [],
        photoCount: 0,
        videoCount: 0,
        message:
          'We could not detect a clear face in your selfie. Please upload a well-lit, front-facing photo.',
      });
      expect(createServiceRoleClient).not.toHaveBeenCalled();
    });

    it('creates a pending claim and returns exact photo/video counts when matches exist', async () => {
      (fetchPublicEventById as jest.Mock).mockResolvedValue({
        id: EVENT_ID,
        name: 'Gala',
        status: 'active',
      });
      (searchEventFaces as jest.Mock).mockResolvedValue({
        status: 'ok',
        matches: [
          { id: MEDIA_ID_1, url: 'https://cdn.example.com/1.jpg', confidence: 0.96, isVideo: false },
          {
            id: '88888888-8888-4888-8888-888888888888',
            url: 'https://cdn.example.com/2.mp4',
            confidence: 0.91,
            isVideo: true,
          },
        ],
      });
      (createServiceRoleClient as jest.Mock).mockReturnValue({
        from: jest.fn().mockReturnValue({
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { id: CLAIM_ID }, error: null }),
            }),
          }),
        }),
      });

      const form = new FormData();
      form.append('eventId', EVENT_ID);
      form.append('selfie', new File([JPEG_BYTES], 'selfie.jpg', { type: 'image/jpeg' }));

      const res = await searchPost(
        new NextRequest('http://localhost:3000/api/find-photos/search', {
          method: 'POST',
          body: form,
        })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.status).toBe('ok');
      expect(body.claimId).toBe(CLAIM_ID);
      expect(body.photoCount).toBe(1);
      expect(body.videoCount).toBe(1);
      expect(body.matches).toHaveLength(2);
    });
  });

  describe('GET /api/claims/[id]/download', () => {
    const NONCE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

    it('blocks unpaid sessions with 402 and mismatched claims with 403', async () => {
      (createServiceRoleClient as jest.Mock).mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: {
                  id: CLAIM_ID,
                  event_id: EVENT_ID,
                  matched_media_ids: [MEDIA_ID_1],
                  payment_status: 'pending',
                },
                error: null,
              }),
            }),
          }),
        }),
      });

      (getStripe as jest.Mock).mockReturnValue({
        checkout: {
          sessions: {
            retrieve: jest
              .fn()
              .mockResolvedValueOnce({ payment_status: 'unpaid', metadata: { claimId: CLAIM_ID } })
              .mockResolvedValueOnce({
                payment_status: 'paid',
                metadata: { claimId: '99999999-9999-4999-8999-999999999999' },
              }),
          },
        },
      });

      const unpaidRes = await claimDownloadGet(
        new NextRequest(
          `http://localhost:3000/api/claims/${CLAIM_ID}/download?session_id=${SESSION_ID}`
        ),
        { params: { id: CLAIM_ID } }
      );
      expect(unpaidRes.status).toBe(402);

      const mismatchRes = await claimDownloadGet(
        new NextRequest(
          `http://localhost:3000/api/claims/${CLAIM_ID}/download?session_id=${SESSION_ID}`
        ),
        { params: { id: CLAIM_ID } }
      );
      expect(mismatchRes.status).toBe(403);
    });

    it('hard-blocks refunded claims with 403 even if Stripe session still reports paid', async () => {
      (createServiceRoleClient as jest.Mock).mockReturnValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: {
                  id: CLAIM_ID,
                  event_id: EVENT_ID,
                  matched_media_ids: [MEDIA_ID_1],
                  payment_status: 'refunded',
                },
                error: null,
              }),
            }),
          }),
        }),
      });

      const res = await claimDownloadGet(
        new NextRequest(
          `http://localhost:3000/api/claims/${CLAIM_ID}/download?session_id=${SESSION_ID}`
        ),
        { params: { id: CLAIM_ID } }
      );
      expect(res.status).toBe(403);
      expect(getStripe).not.toHaveBeenCalled();
    });

    it('validates HMAC token, rejects tampered/expired tokens, and redirects to signed archive URL', async () => {
      const validToken = createClaimDownloadToken(CLAIM_ID, NONCE);
      const futureIso = new Date(Date.now() + 86_400_000).toISOString();
      const pastIso = new Date(Date.now() - 86_400_000).toISOString();

      const updateEqMock = jest.fn().mockResolvedValue({ error: null });
      const buildClient = (expiresAt: string) => ({
        from: jest.fn((table: string) => {
          if (table === 'claims') {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  maybeSingle: jest.fn().mockResolvedValue({
                    data: {
                      id: CLAIM_ID,
                      event_id: EVENT_ID,
                      matched_media_ids: [MEDIA_ID_1],
                      payment_status: 'paid',
                      download_token_nonce: NONCE,
                      download_expires_at: expiresAt,
                      archive_path: `${CLAIM_ID}/archive.zip`,
                      archive_size_bytes: 2048,
                      archive_status: 'ready',
                      download_count: 1,
                    },
                    error: null,
                  }),
                }),
              }),
              update: jest.fn().mockReturnValue({ eq: updateEqMock }),
            };
          }
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { name: 'Winter Gala' },
                  error: null,
                }),
              }),
            }),
          };
        }),
      });

      (createServiceRoleClient as jest.Mock).mockReturnValueOnce(buildClient(futureIso));
      const badTokenRes = await claimDownloadGet(
        new NextRequest(
          `http://localhost:3000/api/claims/${CLAIM_ID}/download?token=tampered-token`
        ),
        { params: { id: CLAIM_ID } }
      );
      expect(badTokenRes.status).toBe(403);

      (createServiceRoleClient as jest.Mock).mockReturnValueOnce(buildClient(pastIso));
      const expiredRes = await claimDownloadGet(
        new NextRequest(
          `http://localhost:3000/api/claims/${CLAIM_ID}/download?token=${encodeURIComponent(validToken)}`
        ),
        { params: { id: CLAIM_ID } }
      );
      expect(expiredRes.status).toBe(410);

      (createServiceRoleClient as jest.Mock).mockReturnValueOnce(buildClient(futureIso));
      (signClaimArchiveDownloadUrl as jest.Mock).mockResolvedValue(
        'https://signed.test/claim-archives/archive.zip'
      );
      const okRes = await claimDownloadGet(
        new NextRequest(
          `http://localhost:3000/api/claims/${CLAIM_ID}/download?token=${encodeURIComponent(validToken)}`
        ),
        { params: { id: CLAIM_ID } }
      );
      expect(okRes.status).toBe(302);
      expect(okRes.headers.get('location')).toBe('https://signed.test/claim-archives/archive.zip');
      expect(updateEqMock).toHaveBeenCalledWith('id', CLAIM_ID);
    });

    it('builds the archive on demand from private storage and returns JSON when ?format=json', async () => {
      global.fetch = jest.fn();
      (getStripe as jest.Mock).mockReturnValue({
        checkout: {
          sessions: {
            retrieve: jest.fn().mockResolvedValue({
              id: SESSION_ID,
              payment_status: 'paid',
              metadata: { claimId: CLAIM_ID },
            }),
          },
        },
      });

      (createServiceRoleClient as jest.Mock).mockReturnValue({
        from: jest.fn((table: string) => {
          if (table === 'claims') {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  maybeSingle: jest.fn().mockResolvedValue({
                    data: {
                      id: CLAIM_ID,
                      event_id: EVENT_ID,
                      matched_media_ids: [MEDIA_ID_1],
                      payment_status: 'paid',
                      download_token_nonce: NONCE,
                      download_expires_at: '2027-01-07T00:00:00.000Z',
                      archive_path: null,
                      archive_size_bytes: null,
                      archive_status: 'none',
                      download_count: 0,
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'payments') {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  maybeSingle: jest.fn().mockResolvedValue({ data: { status: 'succeeded' }, error: null }),
                }),
              }),
            };
          }
          if (table === 'events') {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  maybeSingle: jest.fn().mockResolvedValue({ data: { name: 'Gala' }, error: null }),
                }),
              }),
            };
          }
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                in: jest.fn().mockResolvedValue({
                  data: [{ id: MEDIA_ID_1, file_size_bytes: 1024 }],
                  error: null,
                }),
              }),
            }),
          };
        }),
      });

      (buildAndStoreClaimArchive as jest.Mock).mockResolvedValue({
        archivePath: `${CLAIM_ID}/archive.zip`,
        archiveSizeBytes: 2048,
        fileCount: 1,
      });
      (signClaimArchiveDownloadUrl as jest.Mock).mockResolvedValue(
        'https://signed.test/claim-archives/on-demand.zip'
      );

      const res = await claimDownloadGet(
        new NextRequest(
          `http://localhost:3000/api/claims/${CLAIM_ID}/download?session_id=${SESSION_ID}&format=json`
        ),
        { params: { id: CLAIM_ID } }
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.status).toBe('ready');
      expect(body.downloadUrl).toBe('https://signed.test/claim-archives/on-demand.zip');
      expect(buildAndStoreClaimArchive).toHaveBeenCalledTimes(1);
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });
});
