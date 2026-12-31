import { isRekognitionConfigured } from '@/lib/env';
import { isFaceMatchingConfigured, searchEventFaces } from '@/lib/face-matching';
import { searchCollectionFacesBySelfie } from '@/lib/rekognition';
import { createServiceRoleClient } from '@/lib/supabase/server';

jest.mock('@/lib/env', () => ({
  isRekognitionConfigured: jest.fn(),
}));

jest.mock('@/lib/rekognition', () => ({
  searchCollectionFacesBySelfie: jest.fn(),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: jest.fn(),
}));

const EVENT_ID = '55555555-5555-4555-8555-555555555555';
const UPLOAD_ID_1 = '66666666-6666-4666-8666-666666666666';
const UPLOAD_ID_2 = '77777777-7777-4777-8777-777777777777';
const UPLOAD_ID_FALLBACK = '88888888-8888-4888-8888-888888888888';
const TINY_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

describe('lib/face-matching', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('delegates isFaceMatchingConfigured to isRekognitionConfigured', () => {
    (isRekognitionConfigured as jest.Mock).mockReturnValueOnce(false).mockReturnValueOnce(true);
    expect(isFaceMatchingConfigured()).toBe(false);
    expect(isFaceMatchingConfigured()).toBe(true);
  });

  it('returns provider_unconfigured when Rekognition is not configured', async () => {
    (isRekognitionConfigured as jest.Mock).mockReturnValue(false);

    const outcome = await searchEventFaces({
      eventId: EVENT_ID,
      selfieBytes: TINY_JPEG,
      mimeType: 'image/jpeg',
    });

    expect(outcome).toEqual({ status: 'provider_unconfigured', matches: [] });
    expect(searchCollectionFacesBySelfie).not.toHaveBeenCalled();
    expect(createServiceRoleClient).not.toHaveBeenCalled();
  });

  it('returns no_face_detected when Rekognition finds no face in the selfie', async () => {
    (isRekognitionConfigured as jest.Mock).mockReturnValue(true);
    (searchCollectionFacesBySelfie as jest.Mock).mockResolvedValue({ kind: 'no_face_in_selfie' });

    const outcome = await searchEventFaces({
      eventId: EVENT_ID,
      selfieBytes: TINY_JPEG,
      mimeType: 'image/jpeg',
    });

    expect(outcome).toEqual({ status: 'no_face_detected', matches: [] });
    expect(createServiceRoleClient).not.toHaveBeenCalled();
  });

  it('returns empty matches when collection is missing or has no matching faces', async () => {
    (isRekognitionConfigured as jest.Mock).mockReturnValue(true);
    (searchCollectionFacesBySelfie as jest.Mock)
      .mockResolvedValueOnce({ kind: 'collection_empty', matches: [] })
      .mockResolvedValueOnce({ kind: 'ok', matches: [] });

    await expect(
      searchEventFaces({ eventId: EVENT_ID, selfieBytes: TINY_JPEG, mimeType: 'image/jpeg' })
    ).resolves.toEqual({ status: 'ok', matches: [] });

    await expect(
      searchEventFaces({ eventId: EVENT_ID, selfieBytes: TINY_JPEG, mimeType: 'image/jpeg' })
    ).resolves.toEqual({ status: 'ok', matches: [] });

    expect(createServiceRoleClient).not.toHaveBeenCalled();
  });

  it('deduplicates multi-face hits per upload keeping max similarity and supports ExternalImageId fallback', async () => {
    (isRekognitionConfigured as jest.Mock).mockReturnValue(true);
    (searchCollectionFacesBySelfie as jest.Mock).mockResolvedValue({
      kind: 'ok',
      matches: [
        { rekognitionFaceId: 'face-1a', externalImageId: UPLOAD_ID_1, similarity: 86.0 },
        { rekognitionFaceId: 'face-1b', externalImageId: UPLOAD_ID_1, similarity: 94.5 },
        { rekognitionFaceId: 'face-2', externalImageId: UPLOAD_ID_2, similarity: 112.0 },
        { rekognitionFaceId: 'face-fb', externalImageId: UPLOAD_ID_FALLBACK, similarity: 90.0 },
        { rekognitionFaceId: 'face-bad-ext', externalImageId: 'not-a-uuid', similarity: 99.0 },
      ],
    });

    const facesEqMock = jest.fn();
    const uploadsEqMock = jest.fn();
    const uploadsInMock = jest.fn();
    const storageFromMock = jest.fn((bucket: string) => ({
      createSignedUrls: jest.fn(async (paths: string[]) => ({
        data: paths.map((path) => ({
          path,
          signedUrl: `https://signed.test/${bucket}/${path}`,
          error: null,
        })),
        error: null,
      })),
    }));

    (createServiceRoleClient as jest.Mock).mockReturnValue({
      storage: { from: storageFromMock },
      from: jest.fn((table: string) => {
        if (table === 'faces') {
          return {
            select: jest.fn(() => ({
              eq: facesEqMock.mockReturnValue({
                in: jest.fn().mockResolvedValue({
                  data: [
                    {
                      upload_id: UPLOAD_ID_1,
                      rekognition_face_id: 'face-1a',
                      uploads: {
                        id: UPLOAD_ID_1,
                        file_url: 'https://cdn.example.com/1.jpg',
                        storage_path: `${EVENT_ID}/1.jpg`,
                        preview_path: `${EVENT_ID}/${UPLOAD_ID_1}.webp`,
                        preview_status: 'ready',
                        file_type: 'image',
                      },
                    },
                    {
                      upload_id: UPLOAD_ID_1,
                      rekognition_face_id: 'face-1b',
                      uploads: [
                        {
                          id: UPLOAD_ID_1,
                          file_url: 'https://cdn.example.com/1.jpg',
                          storage_path: `${EVENT_ID}/1.jpg`,
                          preview_path: `${EVENT_ID}/${UPLOAD_ID_1}.webp`,
                          preview_status: 'ready',
                          file_type: 'image',
                        },
                      ],
                    },
                    {
                      upload_id: UPLOAD_ID_2,
                      rekognition_face_id: 'face-2',
                      uploads: {
                        id: UPLOAD_ID_2,
                        file_url: 'https://cdn.example.com/2.mp4',
                        storage_path: `${EVENT_ID}/2.mp4`,
                        preview_path: null,
                        preview_status: 'skipped',
                        file_type: 'video/mp4',
                      },
                    },
                  ],
                  error: null,
                }),
              }),
            })),
          };
        }

        return {
          select: jest.fn(() => ({
            eq: uploadsEqMock.mockReturnValue({
              in: uploadsInMock.mockResolvedValue({
                data: [
                  {
                    id: UPLOAD_ID_FALLBACK,
                    file_url: 'https://cdn.example.com/fallback.jpg',
                    storage_path: `${EVENT_ID}/fallback.jpg`,
                    preview_path: `${EVENT_ID}/${UPLOAD_ID_FALLBACK}.webp`,
                    preview_status: 'ready',
                    file_type: 'image',
                  },
                ],
                error: null,
              }),
            }),
          })),
        };
      }),
    });

    const outcome = await searchEventFaces({
      eventId: EVENT_ID,
      selfieBytes: TINY_JPEG,
      mimeType: 'image/jpeg',
    });

    expect(facesEqMock).toHaveBeenCalledWith('event_id', EVENT_ID);
    expect(uploadsEqMock).toHaveBeenCalledWith('event_id', EVENT_ID);
    expect(uploadsInMock).toHaveBeenCalledWith('id', [UPLOAD_ID_FALLBACK]);
    expect(storageFromMock).toHaveBeenCalledWith('event-previews');
    expect(storageFromMock).not.toHaveBeenCalledWith('event-uploads');

    expect(outcome).toEqual({
      status: 'ok',
      matches: [
        {
          id: UPLOAD_ID_2,
          url: '',
          confidence: 1,
          isVideo: true,
          previewAvailable: false,
        },
        {
          id: UPLOAD_ID_1,
          url: `https://signed.test/event-previews/${EVENT_ID}/${UPLOAD_ID_1}.webp`,
          confidence: 0.945,
          isVideo: false,
          previewAvailable: true,
        },
        {
          id: UPLOAD_ID_FALLBACK,
          url: `https://signed.test/event-previews/${EVENT_ID}/${UPLOAD_ID_FALLBACK}.webp`,
          confidence: 0.9,
          isVideo: false,
          previewAvailable: true,
        },
      ],
    });
  });

  it('throws when resolving matched faces from the database fails', async () => {
    (isRekognitionConfigured as jest.Mock).mockReturnValue(true);
    (searchCollectionFacesBySelfie as jest.Mock).mockResolvedValue({
      kind: 'ok',
      matches: [{ rekognitionFaceId: 'face-1', externalImageId: UPLOAD_ID_1, similarity: 91 }],
    });
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            in: jest.fn().mockResolvedValue({ data: null, error: { message: 'db down' } }),
          })),
        })),
      })),
    });

    await expect(
      searchEventFaces({ eventId: EVENT_ID, selfieBytes: TINY_JPEG, mimeType: 'image/jpeg' })
    ).rejects.toThrow(/Failed to resolve matched event photos/);
  });
});
