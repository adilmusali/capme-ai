import sharp from 'sharp';
import {
  handleGenerateUploadPreview,
  handleGenerateUploadPreviewFailure,
  handleRegenerateEventPreviews,
} from '@/lib/inngest/functions/preview-generation';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { EVENT_PREVIEWS_BUCKET, EVENT_UPLOADS_BUCKET } from '@/lib/storage-buckets';

jest.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: jest.fn(),
}));

const EVENT_ID = '11111111-1111-4111-8111-111111111111';
const UPLOAD_ID = '22222222-2222-4222-8222-222222222222';

function createStepRunner() {
  const sendEvent = jest.fn().mockResolvedValue(undefined);
  return {
    run: async <T,>(_id: string, fn: () => Promise<T> | T): Promise<T> => fn(),
    sendEvent,
  };
}

describe('Inngest preview generation workers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('skips uploads whose preview is already ready', async () => {
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: {
                  id: UPLOAD_ID,
                  event_id: EVENT_ID,
                  storage_path: `${EVENT_ID}/${UPLOAD_ID}.jpg`,
                  file_url: '',
                  file_type: 'image',
                  preview_status: 'ready',
                  preview_path: `${EVENT_ID}/${UPLOAD_ID}.webp`,
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
    });

    const step = createStepRunner();
    const result = await handleGenerateUploadPreview({
      event: { data: { uploadId: UPLOAD_ID, eventId: EVENT_ID } },
      step,
    });

    expect(result).toEqual({ status: 'skipped', reason: 'already_ready' });
  });

  it('generates and stores a watermarked preview for pending image uploads', async () => {
    const sampleJpeg = await sharp({
      create: { width: 120, height: 80, channels: 3, background: { r: 30, g: 90, b: 150 } },
    })
      .jpeg()
      .toBuffer();

    const uploadPreviewMock = jest.fn().mockResolvedValue({ error: null });
    const updateCalls: Array<Record<string, unknown>> = [];

    (createServiceRoleClient as jest.Mock).mockReturnValue({
      storage: {
        from: jest.fn((bucket: string) => {
          if (bucket === EVENT_UPLOADS_BUCKET) {
            return {
              download: jest.fn().mockResolvedValue({
                data: { arrayBuffer: async () => sampleJpeg.buffer.slice(sampleJpeg.byteOffset, sampleJpeg.byteOffset + sampleJpeg.byteLength) },
                error: null,
              }),
            };
          }
          if (bucket === EVENT_PREVIEWS_BUCKET) {
            return { upload: uploadPreviewMock };
          }
          return {};
        }),
      },
      from: jest.fn((table: string) => {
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
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: {
                    id: UPLOAD_ID,
                    event_id: EVENT_ID,
                    storage_path: `${EVENT_ID}/${UPLOAD_ID}.jpg`,
                    file_url: '',
                    file_type: 'image',
                    preview_status: 'pending',
                    preview_path: null,
                  },
                  error: null,
                }),
              }),
            }),
          }),
          update: jest.fn((patch: Record<string, unknown>) => {
            updateCalls.push(patch);
            return {
              eq: jest.fn().mockResolvedValue({ error: null }),
            };
          }),
        };
      }),
    });

    const step = createStepRunner();
    const result = await handleGenerateUploadPreview({
      event: { data: { uploadId: UPLOAD_ID, eventId: EVENT_ID } },
      step,
    });

    expect(result).toEqual({
      status: 'ready',
      previewPath: `${EVENT_ID}/${UPLOAD_ID}.webp`,
    });
    expect(uploadPreviewMock).toHaveBeenCalledWith(
      `${EVENT_ID}/${UPLOAD_ID}.webp`,
      expect.any(Uint8Array),
      { contentType: 'image/webp', upsert: true }
    );
    expect(updateCalls).toEqual([
      { preview_status: 'processing' },
      { preview_path: `${EVENT_ID}/${UPLOAD_ID}.webp`, preview_status: 'ready' },
    ]);
  });

  it('marks preview_status as failed when retries are exhausted', async () => {
    const eqMock = jest.fn().mockResolvedValue({ error: null });
    const updateMock = jest.fn().mockReturnValue({ eq: eqMock });
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({ update: updateMock }),
    });

    await handleGenerateUploadPreviewFailure({
      event: { data: { event: { data: { uploadId: UPLOAD_ID, eventId: EVENT_ID } } } },
      error: new Error('sharp decode failed'),
    });

    expect(updateMock).toHaveBeenCalledWith({ preview_status: 'failed' });
    expect(eqMock).toHaveBeenCalledWith('id', UPLOAD_ID);
  });

  it('fans out preview regeneration events for matching event images', async () => {
    const inResetMock = jest.fn().mockResolvedValue({ error: null });
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            order: jest.fn().mockReturnValue({
              limit: jest.fn().mockReturnValue({
                in: jest.fn().mockResolvedValue({
                  data: [{ id: UPLOAD_ID, event_id: EVENT_ID }],
                  error: null,
                }),
              }),
            }),
          }),
        }),
        update: jest.fn().mockReturnValue({ in: inResetMock }),
      }),
    });

    const step = createStepRunner();
    const result = await handleRegenerateEventPreviews({
      event: { data: { eventId: EVENT_ID, onlyPendingOrFailed: false } },
      step,
    });

    expect(result).toEqual({ queued: 1 });
    expect(inResetMock).toHaveBeenCalledWith('id', [UPLOAD_ID]);
    expect(step.sendEvent).toHaveBeenCalledTimes(1);
  });
});
