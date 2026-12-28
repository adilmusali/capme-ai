import sharp from 'sharp';
import {
  CreateCollectionCommand,
  DeleteCollectionCommand,
  DeleteFacesCommand,
  IndexFacesCommand,
  RekognitionClient,
  SearchFacesByImageCommand,
} from '@aws-sdk/client-rekognition';
import {
  REKOGNITION_MAX_BYTES,
  deleteCollectionFaces,
  deleteEventCollection,
  ensureEventCollection,
  getEventCollectionId,
  getRekognitionClient,
  indexEventUploadFaces,
  normalizeImageForRekognition,
  resetRekognitionClient,
  searchCollectionFacesBySelfie,
  setRekognitionClientForTests,
} from '@/lib/rekognition';
import { detectMediaMimeFromBytes } from '@/lib/upload-validation';

const EVENT_ID = '55555555-5555-4555-8555-555555555555';
const UPLOAD_ID = '66666666-6666-4666-8666-666666666666';

const BASE_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  AWS_REKOGNITION_REGION: 'us-east-1',
  AWS_ACCESS_KEY_ID: 'AKIAEXAMPLE',
  AWS_SECRET_ACCESS_KEY: 'secret-value',
};

describe('lib/rekognition client and image normalizer', () => {
  afterEach(() => {
    resetRekognitionClient();
  });

  describe('getEventCollectionId', () => {
    it('builds isolated lowercase collection IDs using the configured prefix', () => {
      expect(getEventCollectionId(EVENT_ID.toUpperCase(), BASE_ENV)).toBe(
        `capme-event-${EVENT_ID}`
      );
      expect(
        getEventCollectionId(EVENT_ID, {
          ...BASE_ENV,
          AWS_REKOGNITION_COLLECTION_PREFIX: 'capme-prod',
        })
      ).toBe(`capme-prod-${EVENT_ID}`);
    });

    it('rejects non-UUID event IDs', () => {
      expect(() => getEventCollectionId('not-a-uuid', BASE_ENV)).toThrow(/Invalid event ID/);
      expect(() => getEventCollectionId('../escape', BASE_ENV)).toThrow(/Invalid event ID/);
    });
  });

  describe('getRekognitionClient', () => {
    it('caches the client for identical credentials and recreates when config changes', () => {
      const first = getRekognitionClient(BASE_ENV);
      const second = getRekognitionClient(BASE_ENV);
      const third = getRekognitionClient({
        ...BASE_ENV,
        AWS_REKOGNITION_REGION: 'eu-west-1',
      });

      expect(first).toBeInstanceOf(RekognitionClient);
      expect(second).toBe(first);
      expect(third).not.toBe(first);
    });

    it('supports injecting a test client override and resetting cleanly', () => {
      const fakeClient = {} as RekognitionClient;
      setRekognitionClientForTests(fakeClient);
      expect(getRekognitionClient(BASE_ENV)).toBe(fakeClient);

      resetRekognitionClient();
      expect(getRekognitionClient(BASE_ENV)).not.toBe(fakeClient);
    });
  });

  describe('normalizeImageForRekognition', () => {
    it('passes through small JPEG and PNG buffers untouched', async () => {
      const jpegBuffer = await sharp({
        create: { width: 32, height: 32, channels: 3, background: { r: 100, g: 120, b: 140 } },
      })
        .jpeg()
        .toBuffer();
      const pngBuffer = await sharp({
        create: { width: 32, height: 32, channels: 4, background: { r: 20, g: 40, b: 60, alpha: 1 } },
      })
        .png()
        .toBuffer();

      const jpegResult = await normalizeImageForRekognition(
        new Uint8Array(jpegBuffer),
        'image/jpeg'
      );
      const pngResult = await normalizeImageForRekognition(
        new Uint8Array(pngBuffer),
        'image/png'
      );

      expect(jpegResult.converted).toBe(false);
      expect(jpegResult.mimeType).toBe('image/jpeg');
      expect(jpegResult.bytes.byteLength).toBe(jpegBuffer.byteLength);

      expect(pngResult.converted).toBe(false);
      expect(pngResult.mimeType).toBe('image/png');
      expect(pngResult.bytes.byteLength).toBe(pngBuffer.byteLength);
    });

    it('transcodes WebP and GIF images into valid JPEG bytes', async () => {
      const webpBuffer = await sharp({
        create: { width: 64, height: 48, channels: 3, background: { r: 200, g: 80, b: 40 } },
      })
        .webp()
        .toBuffer();
      const gifBuffer = await sharp({
        create: { width: 64, height: 48, channels: 3, background: { r: 40, g: 160, b: 220 } },
      })
        .gif()
        .toBuffer();

      const webpResult = await normalizeImageForRekognition(
        new Uint8Array(webpBuffer),
        'image/webp'
      );
      const gifResult = await normalizeImageForRekognition(
        new Uint8Array(gifBuffer),
        'image/gif'
      );

      expect(webpResult.converted).toBe(true);
      expect(webpResult.mimeType).toBe('image/jpeg');
      expect(detectMediaMimeFromBytes(webpResult.bytes)).toBe('image/jpeg');

      expect(gifResult.converted).toBe(true);
      expect(gifResult.mimeType).toBe('image/jpeg');
      expect(detectMediaMimeFromBytes(gifResult.bytes)).toBe('image/jpeg');
    });

    it('downscales oversized images (> 4.5 MB) to JPEG within the Rekognition byte limit', async () => {
      const width = 1800;
      const height = 1800;
      const rawNoise = Buffer.allocUnsafe(width * height * 3);
      for (let i = 0; i < rawNoise.length; i++) {
        rawNoise[i] = (i * 73 + (i >> 5) * 31) & 0xff;
      }

      const largePng = await sharp(rawNoise, {
        raw: { width, height, channels: 3 },
      })
        .png({ compressionLevel: 0 })
        .toBuffer();

      expect(largePng.byteLength).toBeGreaterThan(REKOGNITION_MAX_BYTES);

      const normalized = await normalizeImageForRekognition(
        new Uint8Array(largePng),
        'image/png'
      );

      expect(normalized.converted).toBe(true);
      expect(normalized.mimeType).toBe('image/jpeg');
      expect(detectMediaMimeFromBytes(normalized.bytes)).toBe('image/jpeg');
      expect(normalized.bytes.byteLength).toBeLessThanOrEqual(REKOGNITION_MAX_BYTES);
    });

    it('rejects empty buffers and non-image MIME types', async () => {
      await expect(
        normalizeImageForRekognition(new Uint8Array([]), 'image/jpeg')
      ).rejects.toThrow(/empty/i);

      await expect(
        normalizeImageForRekognition(new Uint8Array([1, 2, 3]), 'video/mp4')
      ).rejects.toThrow(/Unsupported media type/i);
    });
  });

  describe('Rekognition collection and face operations', () => {
    const TINY_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

    function createNamedError(name: string, message = name): Error {
      const err = new Error(message);
      err.name = name;
      return err;
    }

    it('creates collections idempotently when ResourceAlreadyExistsException occurs', async () => {
      const sendMock = jest
        .fn()
        .mockRejectedValueOnce(createNamedError('ResourceAlreadyExistsException'));
      setRekognitionClientForTests({ send: sendMock } as unknown as RekognitionClient);

      const collectionId = await ensureEventCollection(EVENT_ID, BASE_ENV);
      expect(collectionId).toBe(`capme-event-${EVENT_ID}`);
      expect(sendMock).toHaveBeenCalledTimes(1);
      expect(sendMock.mock.calls[0]?.[0]).toBeInstanceOf(CreateCollectionCommand);
      expect(sendMock.mock.calls[0]?.[0].input).toEqual({
        CollectionId: `capme-event-${EVENT_ID}`,
      });

      sendMock.mockRejectedValueOnce(createNamedError('AccessDeniedException', 'denied'));
      await expect(ensureEventCollection(EVENT_ID, BASE_ENV)).rejects.toThrow(/denied/);
    });

    it('indexes event upload faces and maps bounding box and confidence fields', async () => {
      const sendMock = jest.fn().mockImplementation(async (command: unknown) => {
        if (command instanceof CreateCollectionCommand) {
          return {};
        }
        if (command instanceof IndexFacesCommand) {
          return {
            FaceRecords: [
              {
                Face: {
                  FaceId: 'face-1',
                  ImageId: 'img-1',
                  Confidence: 99.845,
                  BoundingBox: { Width: 0.3, Height: 0.4, Left: 0.2, Top: 0.1 },
                },
              },
              {
                Face: {
                  Confidence: 150,
                  BoundingBox: { Width: -1, Height: 2 },
                },
              },
            ],
          };
        }
        throw new Error('Unexpected command');
      });
      setRekognitionClientForTests({ send: sendMock } as unknown as RekognitionClient);

      const result = await indexEventUploadFaces({
        eventId: EVENT_ID,
        uploadId: UPLOAD_ID,
        imageBytes: TINY_JPEG,
        mimeType: 'image/jpeg',
        env: BASE_ENV,
      });

      expect(result.collectionId).toBe(`capme-event-${EVENT_ID}`);
      expect(result.faces).toEqual([
        {
          rekognitionFaceId: 'face-1',
          rekognitionImageId: 'img-1',
          boundingBox: { width: 0.3, height: 0.4, left: 0.2, top: 0.1 },
          confidence: 99.845,
        },
      ]);

      const indexCmd = sendMock.mock.calls[1]?.[0] as IndexFacesCommand;
      expect(indexCmd.input.ExternalImageId).toBe(UPLOAD_ID);
      expect(indexCmd.input.MaxFaces).toBe(50);
      expect(indexCmd.input.QualityFilter).toBe('AUTO');
      expect(indexCmd.input.DetectionAttributes).toEqual([]);
    });

    it('searches collection faces and handles empty collections and no-face selfies', async () => {
      const sendMock = jest
        .fn()
        .mockResolvedValueOnce({
          FaceMatches: [
            {
              Similarity: 96.2,
              Face: { FaceId: 'face-1', ExternalImageId: UPLOAD_ID },
            },
          ],
        })
        .mockRejectedValueOnce(createNamedError('ResourceNotFoundException'))
        .mockRejectedValueOnce(
          createNamedError(
            'InvalidParameterException',
            'There are no faces in the image. Should be at least 1.'
          )
        )
        .mockRejectedValueOnce(
          createNamedError('InvalidParameterException', 'Invalid threshold value')
        );
      setRekognitionClientForTests({ send: sendMock } as unknown as RekognitionClient);

      const okResult = await searchCollectionFacesBySelfie({
        eventId: EVENT_ID,
        selfieBytes: TINY_JPEG,
        mimeType: 'image/jpeg',
        env: BASE_ENV,
      });
      expect(okResult).toEqual({
        kind: 'ok',
        matches: [{ rekognitionFaceId: 'face-1', externalImageId: UPLOAD_ID, similarity: 96.2 }],
      });
      const searchCmd = sendMock.mock.calls[0]?.[0] as SearchFacesByImageCommand;
      expect(searchCmd.input.MaxFaces).toBe(500);
      expect(searchCmd.input.FaceMatchThreshold).toBe(85);

      const emptyResult = await searchCollectionFacesBySelfie({
        eventId: EVENT_ID,
        selfieBytes: TINY_JPEG,
        mimeType: 'image/jpeg',
        env: BASE_ENV,
      });
      expect(emptyResult).toEqual({ kind: 'collection_empty', matches: [] });

      const noFaceResult = await searchCollectionFacesBySelfie({
        eventId: EVENT_ID,
        selfieBytes: TINY_JPEG,
        mimeType: 'image/jpeg',
        env: BASE_ENV,
      });
      expect(noFaceResult).toEqual({ kind: 'no_face_in_selfie' });

      await expect(
        searchCollectionFacesBySelfie({
          eventId: EVENT_ID,
          selfieBytes: TINY_JPEG,
          mimeType: 'image/jpeg',
          env: BASE_ENV,
        })
      ).rejects.toThrow(/Invalid threshold value/);
    });

    it('deletes collection faces in batches of 1,000 and ignores missing collections', async () => {
      const faceIds = Array.from({ length: 1205 }, (_, i) => `face-${i}`);
      faceIds.push('face-0', '   ');

      const sendMock = jest
        .fn()
        .mockImplementation(async (command: DeleteFacesCommand) => ({
          DeletedFaces: command.input.FaceIds ?? [],
        }));
      setRekognitionClientForTests({ send: sendMock } as unknown as RekognitionClient);

      const emptyDelete = await deleteCollectionFaces(EVENT_ID, ['', '  '], BASE_ENV);
      expect(emptyDelete).toEqual({ deletedCount: 0 });
      expect(sendMock).not.toHaveBeenCalled();

      const deleted = await deleteCollectionFaces(EVENT_ID, faceIds, BASE_ENV);
      expect(deleted).toEqual({ deletedCount: 1205 });
      expect(sendMock).toHaveBeenCalledTimes(2);
      expect((sendMock.mock.calls[0]?.[0] as DeleteFacesCommand).input.FaceIds).toHaveLength(1000);
      expect((sendMock.mock.calls[1]?.[0] as DeleteFacesCommand).input.FaceIds).toHaveLength(205);

      sendMock.mockRejectedValueOnce(createNamedError('ResourceNotFoundException'));
      await expect(deleteCollectionFaces(EVENT_ID, ['face-missing'], BASE_ENV)).resolves.toEqual({
        deletedCount: 0,
      });
    });

    it('deletes an entire event collection idempotently', async () => {
      const sendMock = jest
        .fn()
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(createNamedError('ResourceNotFoundException'));
      setRekognitionClientForTests({ send: sendMock } as unknown as RekognitionClient);

      await expect(deleteEventCollection(EVENT_ID, BASE_ENV)).resolves.toEqual({ deleted: true });
      await expect(deleteEventCollection(EVENT_ID, BASE_ENV)).resolves.toEqual({ deleted: false });
      expect(sendMock.mock.calls[0]?.[0]).toBeInstanceOf(DeleteCollectionCommand);
    });
  });
});
