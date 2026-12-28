import { isFaceMatchingConfigured } from '@/lib/face-matching';
import {
  cleanupUploadFacesFn,
  handleCleanupUploadFaces,
  handleIndexUploadFaces,
  handleIndexUploadFacesFailure,
  handleReindexPendingUploads,
  indexUploadFacesFn,
  reindexPendingUploadsFn,
} from '@/lib/inngest/functions/face-indexing';
import { deleteCollectionFaces, indexEventUploadFaces } from '@/lib/rekognition';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { EVENT_UPLOADS_BUCKET } from '@/lib/uploads-api';

jest.mock('@/lib/face-matching', () => ({
  isFaceMatchingConfigured: jest.fn(),
}));

jest.mock('@/lib/rekognition', () => ({
  indexEventUploadFaces: jest.fn(),
  deleteCollectionFaces: jest.fn(),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: jest.fn(),
}));

const EVENT_ID = '55555555-5555-4555-8555-555555555555';
const UPLOAD_ID = '66666666-6666-4666-8666-666666666666';
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

function createFakeStep() {
  const sendEvent = jest.fn().mockResolvedValue(undefined);
  const run = jest.fn(async (_id: string, fn: () => Promise<unknown> | unknown) => fn()) as <T>(
    id: string,
    fn: () => Promise<T> | T
  ) => Promise<T>;
  return { run, sendEvent };
}

describe('lib/inngest face indexing workers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('registers all three Inngest functions with stable IDs', () => {
    expect(indexUploadFacesFn.id()).toBe('index-upload-faces');
    expect(cleanupUploadFacesFn.id()).toBe('cleanup-upload-faces');
    expect(reindexPendingUploadsFn.id()).toBe('reindex-pending-uploads');
  });

  it('exits early without calling Rekognition when upload is already indexed', async () => {
    const step = createFakeStep();
    const updateMock = jest.fn();
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            eq: jest.fn(() => ({
              maybeSingle: jest.fn().mockResolvedValue({
                data: {
                  id: UPLOAD_ID,
                  event_id: EVENT_ID,
                  file_url: `https://project.supabase.co/storage/v1/object/public/${EVENT_UPLOADS_BUCKET}/${EVENT_ID}/a.jpg`,
                  file_type: 'image',
                  indexing_status: 'indexed',
                },
                error: null,
              }),
            })),
          })),
        })),
        update: updateMock,
      })),
    });

    const result = await handleIndexUploadFaces({
      event: { data: { uploadId: UPLOAD_ID, eventId: EVENT_ID } },
      step,
    });

    expect(result).toEqual({ status: 'skipped', reason: 'already_indexed' });
    expect(updateMock).not.toHaveBeenCalled();
    expect(indexEventUploadFaces).not.toHaveBeenCalled();
  });

  it('marks video uploads as skipped and leaves images pending when provider is unconfigured', async () => {
    const step = createFakeStep();
    const updateMock = jest.fn(() => ({ eq: jest.fn().mockResolvedValue({ error: null }) }));
    const maybeSingleMock = jest
      .fn()
      .mockResolvedValueOnce({
        data: {
          id: UPLOAD_ID,
          event_id: EVENT_ID,
          file_url: 'https://project.supabase.co/storage/v1/object/public/event-uploads/a.mp4',
          file_type: 'video',
          indexing_status: 'pending',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: UPLOAD_ID,
          event_id: EVENT_ID,
          file_url: 'https://project.supabase.co/storage/v1/object/public/event-uploads/a.jpg',
          file_type: 'image',
          indexing_status: 'pending',
        },
        error: null,
      });

    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            eq: jest.fn(() => ({
              maybeSingle: maybeSingleMock,
            })),
          })),
        })),
        update: updateMock,
      })),
    });

    const videoOutcome = await handleIndexUploadFaces({
      event: { data: { uploadId: UPLOAD_ID, eventId: EVENT_ID } },
      step,
    });
    expect(videoOutcome).toEqual({ status: 'skipped', reason: 'video' });
    expect(updateMock).toHaveBeenCalledWith({ indexing_status: 'skipped', indexing_error: null });

    (isFaceMatchingConfigured as jest.Mock).mockReturnValue(false);
    updateMock.mockClear();

    const unconfiguredOutcome = await handleIndexUploadFaces({
      event: { data: { uploadId: UPLOAD_ID, eventId: EVENT_ID } },
      step,
    });
    expect(unconfiguredOutcome).toEqual({ status: 'skipped', reason: 'provider_unconfigured' });
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('downloads image bytes, indexes faces, upserts public.faces, and marks upload indexed', async () => {
    const step = createFakeStep();
    (isFaceMatchingConfigured as jest.Mock).mockReturnValue(true);
    (indexEventUploadFaces as jest.Mock).mockResolvedValue({
      collectionId: `capme-event-${EVENT_ID}`,
      faces: [
        {
          rekognitionFaceId: 'face-1',
          rekognitionImageId: 'img-1',
          boundingBox: { width: 0.2, height: 0.3, left: 0.1, top: 0.1 },
          confidence: 99.5,
        },
      ],
    });

    const uploadUpdates: Array<Record<string, unknown>> = [];
    const upsertMock = jest.fn().mockResolvedValue({ error: null });
    const downloadMock = jest.fn().mockResolvedValue({
      data: { arrayBuffer: async () => JPEG_BYTES.buffer.slice(0) },
      error: null,
    });

    (createServiceRoleClient as jest.Mock).mockReturnValue({
      storage: {
        from: jest.fn(() => ({ download: downloadMock })),
      },
      from: jest.fn((table: string) => {
        if (table === 'faces') {
          return { upsert: upsertMock };
        }
        return {
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              eq: jest.fn(() => ({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: {
                    id: UPLOAD_ID,
                    event_id: EVENT_ID,
                    file_url: `https://project.supabase.co/storage/v1/object/public/${EVENT_UPLOADS_BUCKET}/${EVENT_ID}/photo.jpg`,
                    file_type: 'image',
                    indexing_status: 'pending',
                  },
                  error: null,
                }),
              })),
            })),
          })),
          update: jest.fn((payload: Record<string, unknown>) => {
            uploadUpdates.push(payload);
            return { eq: jest.fn().mockResolvedValue({ error: null }) };
          }),
        };
      }),
    });

    const result = await handleIndexUploadFaces({
      event: { data: { uploadId: UPLOAD_ID, eventId: EVENT_ID } },
      step,
    });

    expect(result).toEqual({ status: 'indexed', faceCount: 1 });
    expect(downloadMock).toHaveBeenCalledWith(`${EVENT_ID}/photo.jpg`);
    expect(upsertMock).toHaveBeenCalledWith(
      [
        {
          event_id: EVENT_ID,
          upload_id: UPLOAD_ID,
          rekognition_collection_id: `capme-event-${EVENT_ID}`,
          rekognition_face_id: 'face-1',
          rekognition_image_id: 'img-1',
          bounding_box: { width: 0.2, height: 0.3, left: 0.1, top: 0.1 },
          confidence: 99.5,
        },
      ],
      { onConflict: 'event_id,rekognition_face_id' }
    );
    expect(uploadUpdates[0]).toEqual({ indexing_status: 'processing', indexing_error: null });
    expect(uploadUpdates[1]).toMatchObject({
      faces_detected: ['face-1'],
      indexing_status: 'indexed',
      indexing_error: null,
    });
  });

  it('records a sanitized failure summary when indexing exhausts retries', async () => {
    const updateMock = jest.fn(() => ({ eq: jest.fn().mockResolvedValue({ error: null }) }));
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn(() => ({ update: updateMock })),
    });

    const longMessage = `  AWS   error\n${'x'.repeat(350)}  `;
    await handleIndexUploadFacesFailure({
      event: { data: { event: { data: { uploadId: UPLOAD_ID, eventId: EVENT_ID } } } },
      error: new Error(longMessage),
    });

    expect(updateMock).toHaveBeenCalledTimes(1);
    const calls = updateMock.mock.calls as unknown as Array<
      [{ indexing_status: string; indexing_error: string }]
    >;
    const payload = calls[0][0];
    expect(payload.indexing_status).toBe('failed');
    expect(payload.indexing_error.length).toBeLessThanOrEqual(300);
    expect(payload.indexing_error).not.toContain('\n');
  });

  it('cleans up deleted faces in Rekognition when configured', async () => {
    const step = createFakeStep();
    (isFaceMatchingConfigured as jest.Mock).mockReturnValue(true);
    (deleteCollectionFaces as jest.Mock).mockResolvedValue({ deletedCount: 2 });

    const res = await handleCleanupUploadFaces({
      event: {
        data: { uploadId: UPLOAD_ID, eventId: EVENT_ID, rekognitionFaceIds: ['face-1', 'face-2'] },
      },
      step,
    });
    expect(res).toEqual({ deletedCount: 2 });
    expect(deleteCollectionFaces).toHaveBeenCalledWith(EVENT_ID, ['face-1', 'face-2']);

    (deleteCollectionFaces as jest.Mock).mockClear();
    const emptyRes = await handleCleanupUploadFaces({
      event: { data: { uploadId: UPLOAD_ID, eventId: EVENT_ID, rekognitionFaceIds: [] } },
      step,
    });
    expect(emptyRes).toEqual({ deletedCount: 0 });
    expect(deleteCollectionFaces).not.toHaveBeenCalled();
  });

  it('fans out capme/upload.created events for pending and failed image uploads', async () => {
    const step = createFakeStep();
    const inMock = jest.fn();
    const eqEventMock = jest.fn().mockResolvedValue({
      data: [{ id: UPLOAD_ID, event_id: EVENT_ID }],
      error: null,
    });

    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            in: inMock.mockReturnValue({
              order: jest.fn(() => ({
                limit: jest.fn(() => ({
                  eq: eqEventMock,
                })),
              })),
            }),
          })),
        })),
      })),
    });

    const result = await handleReindexPendingUploads({
      event: { data: { eventId: EVENT_ID, includeFailed: true } },
      step,
    });

    expect(inMock).toHaveBeenCalledWith('indexing_status', ['pending', 'failed']);
    expect(eqEventMock).toHaveBeenCalledWith('event_id', EVENT_ID);
    expect(result).toEqual({ queued: 1 });
    expect(step.sendEvent).toHaveBeenCalledWith('queue-upload-indexing', [
      expect.objectContaining({
        name: 'capme/upload.created',
        data: { uploadId: UPLOAD_ID, eventId: EVENT_ID },
      }),
    ]);
  });
});
