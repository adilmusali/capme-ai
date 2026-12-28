import { RekognitionClient } from '@aws-sdk/client-rekognition';
import sharp from 'sharp';
import { getRekognitionConfig } from '@/lib/env';
import { isValidUuid, type AllowedMediaMime } from '@/lib/upload-validation';

/**
 * AWS Rekognition inline Bytes payloads cap at 5 MB; normalize slightly below
 * that ceiling to leave headroom for request encoding overhead.
 */
export const REKOGNITION_MAX_BYTES = 4.5 * 1024 * 1024;
export const REKOGNITION_HARD_MAX_BYTES = 5 * 1024 * 1024;

const REKOGNITION_MAX_DIMENSION = 2048;
const REKOGNITION_FALLBACK_DIMENSION = 1280;
const REKOGNITION_JPEG_QUALITIES = [88, 76, 64, 52] as const;

type RekognitionInputMime = Extract<
  AllowedMediaMime,
  'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'
>;

export type RekognitionNormalizedMime = 'image/jpeg' | 'image/png';

export interface NormalizedRekognitionImage {
  bytes: Uint8Array;
  mimeType: RekognitionNormalizedMime;
  converted: boolean;
}

interface CachedClientEntry {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  client: RekognitionClient;
}

let cachedClient: CachedClientEntry | null = null;
let testClientOverride: RekognitionClient | null = null;

function isRekognitionImageMime(mime: AllowedMediaMime): mime is RekognitionInputMime {
  return (
    mime === 'image/jpeg' ||
    mime === 'image/png' ||
    mime === 'image/webp' ||
    mime === 'image/gif'
  );
}

/**
 * Overrides the Rekognition client in tests. Pass null to restore normal creation.
 */
export function setRekognitionClientForTests(client: RekognitionClient | null): void {
  testClientOverride = client;
}

/**
 * Clears the cached AWS Rekognition client instance.
 */
export function resetRekognitionClient(): void {
  cachedClient = null;
  testClientOverride = null;
}

/**
 * Returns a lazily created, cached AWS Rekognition client configured from env vars.
 * Recreates the client if region or credentials change.
 */
export function getRekognitionClient(env: NodeJS.ProcessEnv = process.env): RekognitionClient {
  if (testClientOverride) {
    return testClientOverride;
  }

  const config = getRekognitionConfig(env);
  if (
    cachedClient &&
    cachedClient.region === config.region &&
    cachedClient.accessKeyId === config.accessKeyId &&
    cachedClient.secretAccessKey === config.secretAccessKey
  ) {
    return cachedClient.client;
  }

  const client = new RekognitionClient({
    region: config.region,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  cachedClient = {
    region: config.region,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    client,
  };

  return client;
}

/**
 * Builds the isolated AWS Rekognition collection ID for a single event.
 * Keeps every event's biometric face index completely separate.
 */
export function getEventCollectionId(
  eventId: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  const cleanEventId = eventId?.trim();
  if (!isValidUuid(cleanEventId)) {
    throw new Error('Invalid event ID for Rekognition collection');
  }

  const { collectionPrefix } = getRekognitionConfig(env);
  return `${collectionPrefix}-${cleanEventId.toLowerCase()}`;
}

async function encodeJpegWithinDimension(
  bytes: Uint8Array,
  maxDimension: number,
  quality: number
): Promise<Uint8Array> {
  const output = await sharp(bytes, { animated: false })
    .rotate()
    .resize({
      width: maxDimension,
      height: maxDimension,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();

  return new Uint8Array(output.buffer, output.byteOffset, output.byteLength);
}

/**
 * Normalizes uploaded or selfie image bytes to meet AWS Rekognition requirements
 * (JPEG or PNG only, max 5 MB inline payload).
 *
 * Small JPEG and PNG buffers are returned untouched to preserve original quality
 * and avoid unnecessary CPU work. WebP, GIF (first frame), and oversized images
 * are EXIF-rotated, resized inside 2048x2048, and re-encoded to JPEG.
 */
export async function normalizeImageForRekognition(
  bytes: Uint8Array,
  mimeType: AllowedMediaMime
): Promise<NormalizedRekognitionImage> {
  if (!isRekognitionImageMime(mimeType)) {
    throw new Error(`Unsupported media type for face recognition: ${mimeType}`);
  }

  if (!bytes || bytes.byteLength === 0) {
    throw new Error('Image buffer is empty');
  }

  const needsFormatConversion = mimeType === 'image/webp' || mimeType === 'image/gif';
  const needsSizeReduction = bytes.byteLength > REKOGNITION_MAX_BYTES;

  if (!needsFormatConversion && !needsSizeReduction) {
    return {
      bytes,
      mimeType,
      converted: false,
    };
  }

  let output = await encodeJpegWithinDimension(
    bytes,
    REKOGNITION_MAX_DIMENSION,
    REKOGNITION_JPEG_QUALITIES[0]
  );

  for (let i = 1; i < REKOGNITION_JPEG_QUALITIES.length && output.byteLength > REKOGNITION_MAX_BYTES; i++) {
    output = await encodeJpegWithinDimension(
      bytes,
      REKOGNITION_MAX_DIMENSION,
      REKOGNITION_JPEG_QUALITIES[i]
    );
  }

  if (output.byteLength > REKOGNITION_MAX_BYTES) {
    output = await encodeJpegWithinDimension(bytes, REKOGNITION_FALLBACK_DIMENSION, 60);
  }

  if (output.byteLength > REKOGNITION_HARD_MAX_BYTES) {
    throw new Error('Normalized image still exceeds the AWS Rekognition 5 MB limit');
  }

  return {
    bytes: output,
    mimeType: 'image/jpeg',
    converted: true,
  };
}
