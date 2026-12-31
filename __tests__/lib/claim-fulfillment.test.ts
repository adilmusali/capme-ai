import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildAndStoreClaimArchive,
  buildClaimArchiveStoragePath,
  buildClaimDownloadFilename,
  computeDownloadExpiryIso,
  createClaimDownloadToken,
  invalidateClaimArchive,
  verifyClaimDownloadToken,
} from '@/lib/claim-fulfillment';
import { CLAIM_ARCHIVES_BUCKET, EVENT_UPLOADS_BUCKET } from '@/lib/storage-buckets';
import type { Database } from '@/lib/supabase';

const CLAIM_ID = '11111111-1111-4111-8111-111111111111';
const EVENT_ID = '22222222-2222-4222-8222-222222222222';
const NONCE = '33333333-3333-4333-8333-333333333333';
const UPLOAD_1 = '44444444-4444-4444-8444-444444444444';
const UPLOAD_2 = '55555555-5555-4555-8555-555555555555';

const TEST_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  DOWNLOAD_TOKEN_SECRET: 'super-secret-download-token-key-32chars!!',
  DOWNLOAD_LINK_TTL_DAYS: '7',
};

describe('lib/claim-fulfillment', () => {
  it('generates and verifies HMAC download tokens in constant time and rejects tampering', () => {
    const token = createClaimDownloadToken(CLAIM_ID, NONCE, TEST_ENV);
    expect(token.length).toBeGreaterThan(20);

    expect(verifyClaimDownloadToken(CLAIM_ID, NONCE, token, TEST_ENV)).toBe(true);
    expect(verifyClaimDownloadToken(CLAIM_ID, NONCE, `${token}x`, TEST_ENV)).toBe(false);
    expect(verifyClaimDownloadToken(CLAIM_ID, EVENT_ID, token, TEST_ENV)).toBe(false);
    expect(verifyClaimDownloadToken(CLAIM_ID, null, token, TEST_ENV)).toBe(false);
    expect(verifyClaimDownloadToken('not-a-uuid', NONCE, token, TEST_ENV)).toBe(false);
  });

  it('builds safe archive paths, download filenames, and expiry timestamps', () => {
    expect(buildClaimArchiveStoragePath(CLAIM_ID)).toBe(`${CLAIM_ID}/archive.zip`);
    expect(buildClaimDownloadFilename('Winter Gala 2026!', CLAIM_ID)).toBe(
      'capme-winter-gala-2026-11111111.zip'
    );

    const base = new Date('2026-12-31T00:00:00.000Z');
    expect(computeDownloadExpiryIso(base, TEST_ENV)).toBe('2027-01-07T00:00:00.000Z');
  });

  it('rejects building an archive for unpaid or refunded claims', async () => {
    const mockClient = {
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: {
                id: CLAIM_ID,
                event_id: EVENT_ID,
                matched_media_ids: [UPLOAD_1],
                payment_status: 'refunded',
              },
              error: null,
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient<Database>;

    await expect(buildAndStoreClaimArchive(CLAIM_ID, mockClient)).rejects.toThrow(/not eligible/i);
  });

  it('downloads matched originals from private event-uploads and stores a valid ZIP in claim-archives', async () => {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x11, 0x22]);
    const uploadedArchives: Array<{ path: string; body: Buffer }> = [];
    const claimUpdates: Array<Record<string, unknown>> = [];

    const mockClient = {
      storage: {
        from: jest.fn((bucket: string) => {
          if (bucket === EVENT_UPLOADS_BUCKET) {
            return {
              download: jest.fn(async (path: string) => {
                if (path.includes('missing')) {
                  return { data: null, error: { message: 'not found' } };
                }
                return {
                  data: { arrayBuffer: async () => jpegBytes.buffer.slice(0) },
                  error: null,
                };
              }),
            };
          }
          if (bucket === CLAIM_ARCHIVES_BUCKET) {
            return {
              upload: jest.fn(async (path: string, body: Buffer) => {
                uploadedArchives.push({ path, body });
                return { error: null };
              }),
            };
          }
          return {};
        }),
      },
      from: jest.fn((table: string) => {
        if (table === 'claims') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: {
                    id: CLAIM_ID,
                    event_id: EVENT_ID,
                    matched_media_ids: [UPLOAD_1, UPLOAD_2],
                    payment_status: 'paid',
                  },
                  error: null,
                }),
              }),
            }),
            update: jest.fn((patch: Record<string, unknown>) => {
              claimUpdates.push(patch);
              return { eq: jest.fn().mockResolvedValue({ error: null }) };
            }),
          };
        }
        if (table === 'events') {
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
        }
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              in: jest.fn().mockResolvedValue({
                data: [
                  { id: UPLOAD_1, storage_path: `${EVENT_ID}/photo-1.jpg`, file_url: '', file_type: 'image' },
                  { id: UPLOAD_2, storage_path: `${EVENT_ID}/missing.jpg`, file_url: '', file_type: 'image' },
                ],
                error: null,
              }),
            }),
          }),
        };
      }),
    } as unknown as SupabaseClient<Database>;

    const result = await buildAndStoreClaimArchive(CLAIM_ID, mockClient);

    expect(result.archivePath).toBe(`${CLAIM_ID}/archive.zip`);
    expect(result.fileCount).toBe(1);
    expect(result.archiveSizeBytes).toBeGreaterThan(22);
    expect(uploadedArchives).toHaveLength(1);
    expect(uploadedArchives[0].body[0]).toBe(0x50);
    expect(uploadedArchives[0].body[1]).toBe(0x4b);
    expect(claimUpdates).toEqual([
      { archive_status: 'building' },
      {
        archive_path: `${CLAIM_ID}/archive.zip`,
        archive_size_bytes: result.archiveSizeBytes,
        archive_status: 'ready',
      },
    ]);
  });

  it('invalidates cached claim archives by removing the storage object and resetting claim columns', async () => {
    const removeMock = jest.fn().mockResolvedValue({ error: null });
    const updateMock = jest.fn().mockReturnValue({ eq: jest.fn().mockResolvedValue({ error: null }) });
    const mockClient = {
      storage: {
        from: jest.fn().mockReturnValue({ remove: removeMock }),
      },
      from: jest.fn().mockReturnValue({ update: updateMock }),
    } as unknown as SupabaseClient<Database>;

    await invalidateClaimArchive(CLAIM_ID, `${CLAIM_ID}/archive.zip`, mockClient);

    expect(removeMock).toHaveBeenCalledWith([`${CLAIM_ID}/archive.zip`]);
    expect(updateMock).toHaveBeenCalledWith({
      archive_path: null,
      archive_size_bytes: null,
      archive_status: 'none',
    });
  });
});
