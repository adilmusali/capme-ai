import {
  CreateCollectionCommand,
  DeleteCollectionCommand,
  DeleteFacesCommand,
  IndexFacesCommand,
  RekognitionClient,
  SearchFacesByImageCommand,
} from '@aws-sdk/client-rekognition';
import sharp from 'sharp';
import { getRekognitionConfig } from '@/lib/env';
import type { FaceBoundingBox } from '@/lib/types';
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
const MAX_INDEX_FACES_PER_IMAGE = 50;
const DEFAULT_SEARCH_MAX_FACES = 500;
const MAX_SEARCH_FACES = 4096;
const MAX_DELETE_FACES_BATCH = 1000;

export interface IndexedFaceDetection {
  rekognitionFaceId: string;
  rekognitionImageId: string | null;
  boundingBox: FaceBoundingBox;
  confidence: number;
}

export interface IndexEventUploadFacesParams {
  eventId: string;
  uploadId: string;
  imageBytes: Uint8Array;
  mimeType: AllowedMediaMime;
  env?: NodeJS.ProcessEnv;
}

export interface IndexEventUploadFacesResult {
  collectionId: string;
  faces: IndexedFaceDetection[];
}

export interface SelfieFaceMatch {
  rekognitionFaceId: string;
  externalImageId: string | null;
  similarity: number;
}

export interface SearchCollectionFacesParams {
  eventId: string;
  selfieBytes: Uint8Array;
  mimeType: AllowedMediaMime;
  maxFaces?: number;
  threshold?: number;
  env?: NodeJS.ProcessEnv;
}

export type SearchCollectionFacesResult =
  | { kind: 'ok'; matches: SelfieFaceMatch[] }
  | { kind: 'collection_empty'; matches: [] }
  | { kind: 'no_face_in_selfie' };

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

function getAwsErrorName(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error && typeof error.name === 'string') {
    return error.name;
  }
  return '';
}

function isNoFaceInImageError(error: unknown): boolean {
  if (getAwsErrorName(error) !== 'InvalidParameterException') {
    return false;
  }
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /no faces?\b|at least 1/i.test(message);
}

function clampUnit(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function clampPercent(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/**
 * Ensures an isolated Rekognition collection exists for the given event.
 * Treats an already-existing collection as an idempotent success.
 */
export async function ensureEventCollection(
  eventId: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<string> {
  const collectionId = getEventCollectionId(eventId, env);
  const client = getRekognitionClient(env);

  try {
    await client.send(new CreateCollectionCommand({ CollectionId: collectionId }));
  } catch (error) {
    if (getAwsErrorName(error) !== 'ResourceAlreadyExistsException') {
      throw error;
    }
  }

  return collectionId;
}

/**
 * Indexes up to 50 faces from an event upload image into the event's Rekognition collection.
 */
export async function indexEventUploadFaces(
  params: IndexEventUploadFacesParams
): Promise<IndexEventUploadFacesResult> {
  const cleanUploadId = params.uploadId?.trim();
  if (!isValidUuid(cleanUploadId)) {
    throw new Error('Invalid upload ID for Rekognition indexing');
  }

  const env = params.env ?? process.env;
  const collectionId = await ensureEventCollection(params.eventId, env);
  const normalized = await normalizeImageForRekognition(params.imageBytes, params.mimeType);
  const client = getRekognitionClient(env);

  const response = await client.send(
    new IndexFacesCommand({
      CollectionId: collectionId,
      Image: { Bytes: normalized.bytes },
      ExternalImageId: cleanUploadId.toLowerCase(),
      MaxFaces: MAX_INDEX_FACES_PER_IMAGE,
      QualityFilter: 'AUTO',
      DetectionAttributes: [],
    })
  );

  const faces: IndexedFaceDetection[] = [];
  for (const record of response.FaceRecords ?? []) {
    const faceId = record.Face?.FaceId?.trim();
    if (!faceId) continue;

    const box = record.Face?.BoundingBox;
    faces.push({
      rekognitionFaceId: faceId,
      rekognitionImageId: record.Face?.ImageId?.trim() || null,
      boundingBox: {
        width: clampUnit(box?.Width),
        height: clampUnit(box?.Height),
        left: clampUnit(box?.Left),
        top: clampUnit(box?.Top),
      },
      confidence: clampPercent(record.Face?.Confidence),
    });
  }

  return { collectionId, faces };
}

/**
 * Searches an event's Rekognition collection for faces matching a guest selfie.
 * Distinguishes between an empty/missing collection and a selfie with no detectable face.
 */
export async function searchCollectionFacesBySelfie(
  params: SearchCollectionFacesParams
): Promise<SearchCollectionFacesResult> {
  const env = params.env ?? process.env;
  const config = getRekognitionConfig(env);
  const collectionId = getEventCollectionId(params.eventId, env);
  const normalized = await normalizeImageForRekognition(params.selfieBytes, params.mimeType);
  const client = getRekognitionClient(env);

  const maxFaces =
    typeof params.maxFaces === 'number' && Number.isFinite(params.maxFaces)
      ? Math.min(MAX_SEARCH_FACES, Math.max(1, Math.floor(params.maxFaces)))
      : DEFAULT_SEARCH_MAX_FACES;
  const threshold =
    typeof params.threshold === 'number' && Number.isFinite(params.threshold)
      ? Math.min(99, Math.max(50, params.threshold))
      : config.matchThreshold;

  try {
    const response = await client.send(
      new SearchFacesByImageCommand({
        CollectionId: collectionId,
        Image: { Bytes: normalized.bytes },
        MaxFaces: maxFaces,
        FaceMatchThreshold: threshold,
        QualityFilter: 'AUTO',
      })
    );

    const matches: SelfieFaceMatch[] = [];
    for (const match of response.FaceMatches ?? []) {
      const faceId = match.Face?.FaceId?.trim();
      if (!faceId) continue;

      matches.push({
        rekognitionFaceId: faceId,
        externalImageId: match.Face?.ExternalImageId?.trim() || null,
        similarity: clampPercent(match.Similarity),
      });
    }

    return { kind: 'ok', matches };
  } catch (error) {
    if (getAwsErrorName(error) === 'ResourceNotFoundException') {
      return { kind: 'collection_empty', matches: [] };
    }
    if (isNoFaceInImageError(error)) {
      return { kind: 'no_face_in_selfie' };
    }
    throw error;
  }
}

/**
 * Deletes face IDs from an event's Rekognition collection in chunks of up to 1,000 IDs.
 * Ignores missing collections so cleanup retries remain idempotent.
 */
export async function deleteCollectionFaces(
  eventId: string,
  rekognitionFaceIds: string[],
  env: NodeJS.ProcessEnv = process.env
): Promise<{ deletedCount: number }> {
  const uniqueFaceIds = Array.from(
    new Set(rekognitionFaceIds.map((id) => id.trim()).filter((id) => id.length > 0))
  );
  if (uniqueFaceIds.length === 0) {
    return { deletedCount: 0 };
  }

  const collectionId = getEventCollectionId(eventId, env);
  const client = getRekognitionClient(env);
  let deletedCount = 0;

  for (let i = 0; i < uniqueFaceIds.length; i += MAX_DELETE_FACES_BATCH) {
    const chunk = uniqueFaceIds.slice(i, i + MAX_DELETE_FACES_BATCH);
    try {
      const response = await client.send(
        new DeleteFacesCommand({
          CollectionId: collectionId,
          FaceIds: chunk,
        })
      );
      deletedCount += response.DeletedFaces?.length ?? 0;
    } catch (error) {
      if (getAwsErrorName(error) === 'ResourceNotFoundException') {
        break;
      }
      throw error;
    }
  }

  return { deletedCount };
}

/**
 * Deletes an event's entire Rekognition collection.
 * Ignores missing collections so retention cleanup remains idempotent.
 */
export async function deleteEventCollection(
  eventId: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<{ deleted: boolean }> {
  const collectionId = getEventCollectionId(eventId, env);
  const client = getRekognitionClient(env);

  try {
    await client.send(new DeleteCollectionCommand({ CollectionId: collectionId }));
    return { deleted: true };
  } catch (error) {
    if (getAwsErrorName(error) === 'ResourceNotFoundException') {
      return { deleted: false };
    }
    throw error;
  }
}
