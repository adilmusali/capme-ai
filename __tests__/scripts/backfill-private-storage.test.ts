import sharp from 'sharp';
import {
  extractEventUploadPath,
  extractLegacyBrandingPath,
  formatBackfillReport,
  runPrivateStorageBackfill,
} from '@/scripts/private-storage-backfill.cjs';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const EVENT_ID = '22222222-2222-4222-8222-222222222222';
const UPLOAD_ID = '33333333-3333-4333-8333-333333333333';

describe('scripts/private-storage-backfill', () => {
  it('parses legacy branding URLs and event-uploads storage paths safely', () => {
    expect(
      extractLegacyBrandingPath(
        `https://proj.supabase.co/storage/v1/object/public/event-uploads/branding/${USER_ID}/logo.png`
      )
    ).toEqual({
      sourcePath: `branding/${USER_ID}/logo.png`,
      targetPath: `${USER_ID}/logo.png`,
    });

    expect(
      extractLegacyBrandingPath(
        `https://proj.supabase.co/storage/v1/object/public/branding-assets/${USER_ID}/logo.png`
      )
    ).toBeNull();

    expect(
      extractEventUploadPath({
        storage_path: null,
        file_url: `https://proj.supabase.co/storage/v1/object/public/event-uploads/${EVENT_ID}/a.jpg`,
      })
    ).toBe(`${EVENT_ID}/a.jpg`);
  });

  it('reports pending work in dry-run mode without mutating storage or database', async () => {
    const mockSupabase = {
      from: jest.fn((table: string) => {
        if (table === 'user_settings') {
          return {
            select: jest.fn().mockReturnValue({
              like: jest.fn().mockResolvedValue({
                data: [
                  {
                    user_id: USER_ID,
                    logo_url: `https://proj.supabase.co/storage/v1/object/public/event-uploads/branding/${USER_ID}/logo.png`,
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'profiles') {
          return {
            select: jest.fn().mockReturnValue({
              like: jest.fn().mockResolvedValue({ data: [], error: null }),
            }),
          };
        }
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              or: jest.fn().mockResolvedValue({
                data: [
                  {
                    id: UPLOAD_ID,
                    event_id: EVENT_ID,
                    file_url: `https://proj.supabase.co/storage/v1/object/public/event-uploads/${EVENT_ID}/${UPLOAD_ID}.jpg`,
                    storage_path: null,
                    preview_path: null,
                    preview_status: 'pending',
                    file_size_bytes: null,
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      }),
    };

    const summary = await runPrivateStorageBackfill({ supabase: mockSupabase, apply: false });

    expect(summary.mode).toBe('dry-run');
    expect(summary.logosFound).toBe(1);
    expect(summary.previewsFound).toBe(1);
    expect(summary.readyForCutover).toBe(false);
    expect(formatBackfillReport(summary)).toContain('Ready for event-uploads lockdown: NO');
  });

  it('migrates legacy logos to branding-assets and backfills watermarked previews in apply mode', async () => {
    const sampleJpeg = await sharp({
      create: { width: 80, height: 60, channels: 3, background: { r: 60, g: 100, b: 140 } },
    })
      .jpeg()
      .toBuffer();
    const samplePng = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 200, g: 50, b: 50 } },
    })
      .png()
      .toBuffer();

    const uploadCalls: Array<{ bucket: string; path: string }> = [];
    const removeCalls: Array<{ bucket: string; paths: string[] }> = [];
    const uploadUpdates: Array<Record<string, unknown>> = [];

    const mockSupabase = {
      storage: {
        from: jest.fn((bucket: string) => ({
          download: jest.fn(async (path: string) => ({
            data: {
              arrayBuffer: async () =>
                path.startsWith('branding/')
                  ? samplePng.buffer.slice(samplePng.byteOffset, samplePng.byteOffset + samplePng.byteLength)
                  : sampleJpeg.buffer.slice(sampleJpeg.byteOffset, sampleJpeg.byteOffset + sampleJpeg.byteLength),
            },
            error: null,
          })),
          upload: jest.fn(async (path: string) => {
            uploadCalls.push({ bucket, path });
            return { error: null };
          }),
          getPublicUrl: jest.fn((path: string) => ({
            data: { publicUrl: `https://proj.supabase.co/storage/v1/object/public/${bucket}/${path}` },
          })),
          remove: jest.fn(async (paths: string[]) => {
            removeCalls.push({ bucket, paths });
            return { error: null };
          }),
        })),
      },
      from: jest.fn((table: string) => {
        if (table === 'user_settings') {
          return {
            select: jest.fn().mockReturnValue({
              like: jest.fn().mockResolvedValue({
                data: [
                  {
                    user_id: USER_ID,
                    logo_url: `https://proj.supabase.co/storage/v1/object/public/event-uploads/branding/${USER_ID}/logo.png`,
                  },
                ],
                error: null,
              }),
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
            update: jest.fn().mockReturnValue({
              eq: jest.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        if (table === 'profiles') {
          return {
            select: jest.fn().mockReturnValue({
              like: jest.fn().mockResolvedValue({ data: [], error: null }),
            }),
          };
        }
        if (table === 'events') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({ data: { organizer_id: null }, error: null }),
              }),
            }),
          };
        }
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              or: jest.fn().mockResolvedValue({
                data: [
                  {
                    id: UPLOAD_ID,
                    event_id: EVENT_ID,
                    file_url: `https://proj.supabase.co/storage/v1/object/public/event-uploads/${EVENT_ID}/${UPLOAD_ID}.jpg`,
                    storage_path: null,
                    preview_path: null,
                    preview_status: 'pending',
                    file_size_bytes: null,
                  },
                ],
                error: null,
              }),
            }),
          }),
          update: jest.fn((patch: Record<string, unknown>) => {
            uploadUpdates.push(patch);
            return { eq: jest.fn().mockResolvedValue({ error: null }) };
          }),
        };
      }),
    };

    const summary = await runPrivateStorageBackfill({ supabase: mockSupabase, apply: true });

    expect(summary.logosMigrated).toBe(1);
    expect(summary.previewsGenerated).toBe(1);
    expect(summary.readyForCutover).toBe(true);
    expect(uploadCalls).toEqual([
      { bucket: 'branding-assets', path: `${USER_ID}/logo.png` },
      { bucket: 'event-previews', path: `${EVENT_ID}/${UPLOAD_ID}.webp` },
    ]);
    expect(removeCalls).toEqual([
      { bucket: 'event-uploads', paths: [`branding/${USER_ID}/logo.png`] },
    ]);
    expect(uploadUpdates[0]).toMatchObject({
      storage_path: `${EVENT_ID}/${UPLOAD_ID}.jpg`,
      preview_path: `${EVENT_ID}/${UPLOAD_ID}.webp`,
      preview_status: 'ready',
      file_size_bytes: sampleJpeg.byteLength,
    });
  }, 15_000);
});
