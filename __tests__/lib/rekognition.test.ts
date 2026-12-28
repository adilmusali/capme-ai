import sharp from 'sharp';
import { RekognitionClient } from '@aws-sdk/client-rekognition';
import {
  REKOGNITION_MAX_BYTES,
  getEventCollectionId,
  getRekognitionClient,
  normalizeImageForRekognition,
  resetRekognitionClient,
  setRekognitionClientForTests,
} from '@/lib/rekognition';
import { detectMediaMimeFromBytes } from '@/lib/upload-validation';

const EVENT_ID = '55555555-5555-4555-8555-555555555555';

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
});
