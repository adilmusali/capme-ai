import type { SupabaseClient } from '@supabase/supabase-js';
import { isRekognitionConfigured } from '@/lib/env';
import { logger } from '@/lib/logger';
import { searchCollectionFacesBySelfie, type SelfieFaceMatch } from '@/lib/rekognition';
import { EVENT_PREVIEWS_BUCKET, EVENT_UPLOADS_BUCKET } from '@/lib/storage-buckets';
import { resolveUploadStoragePath, signWatermarkedPreviewUrls } from '@/lib/storage-urls';
import type { Database } from '@/lib/supabase';
import { createServiceRoleClient } from '@/lib/supabase/server';
import {
  isValidUuid,
  validateMediaFileBytes,
  type AllowedMediaMime,
} from '@/lib/upload-validation';
import {
  buildSafePreviewStoragePath,
  generateWatermarkedPreview,
  resolveEventWatermarkOptions,
  type WatermarkOptions,
} from '@/lib/watermark';

const MAX_ON_DEMAND_PREVIEWS_PER_SEARCH = 10;
const ON_DEMAND_PREVIEW_CONCURRENCY = 3;

export interface FaceMatchItem {
  id: string;
  url: string;
  confidence: number;
  isVideo: boolean;
  previewAvailable?: boolean;
}

export interface FaceSearchRequest {
  eventId: string;
  selfieBytes: Uint8Array;
  mimeType: AllowedMediaMime;
}

export type FaceSearchOutcome =
  | { status: 'provider_unconfigured'; matches: [] }
  | { status: 'no_face_detected'; matches: [] }
  | { status: 'ok'; matches: FaceMatchItem[] };

interface JoinedUpload {
  id: string;
  file_url?: string | null;
  storage_path?: string | null;
  preview_path?: string | null;
  preview_status?: string | null;
  file_type: string;
}

interface FaceJoinRow {
  upload_id: string;
  rekognition_face_id: string;
  uploads: JoinedUpload | JoinedUpload[] | null;
}

interface PendingMatchCandidate {
  id: string;
  confidence: number;
  isVideo: boolean;
  storagePath: string | null;
  previewPath: string | null;
  previewReady: boolean;
}

function resolveJoinedUpload(value: FaceJoinRow['uploads']): JoinedUpload | null {
  if (!value) return null;
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

function clampConfidence(similarity: number): number {
  if (!Number.isFinite(similarity)) return 0;
  return Math.min(1, Math.max(0, similarity / 100));
}

function isVideoType(fileType: string | null | undefined): boolean {
  const normalized = (fileType ?? '').toLowerCase();
  return normalized === 'video' || normalized.startsWith('video/');
}

function upsertBestCandidate(
  byUploadId: Map<string, PendingMatchCandidate>,
  upload: JoinedUpload,
  similarity: number
): void {
  const confidence = clampConfidence(similarity);
  const existing = byUploadId.get(upload.id);
  if (!existing || confidence > existing.confidence) {
    const previewPath = upload.preview_path?.trim() || null;
    byUploadId.set(upload.id, {
      id: upload.id,
      confidence,
      isVideo: isVideoType(upload.file_type),
      storagePath: resolveUploadStoragePath(upload),
      previewPath,
      previewReady: Boolean(previewPath && upload.preview_status === 'ready'),
    });
  }
}

async function generateMissingPreviewOnDemand(
  eventId: string,
  candidate: PendingMatchCandidate,
  watermarkOptions: WatermarkOptions,
  serviceClient: SupabaseClient<Database>
): Promise<string | null> {
  if (!candidate.storagePath) return null;
  try {
    const { data: blob, error: downloadError } = await serviceClient.storage
      .from(EVENT_UPLOADS_BUCKET)
      .download(candidate.storagePath);
    if (downloadError || !blob) return null;

    const imageBytes = new Uint8Array(await blob.arrayBuffer());
    const validated = validateMediaFileBytes(imageBytes);
    if (!validated.ok || validated.mediaType !== 'image') return null;

    const preview = await generateWatermarkedPreview(
      imageBytes,
      validated.mimeType,
      watermarkOptions
    );
    const previewPath = buildSafePreviewStoragePath(eventId, candidate.id);

    const { error: uploadError } = await serviceClient.storage
      .from(EVENT_PREVIEWS_BUCKET)
      .upload(previewPath, preview.bytes, {
        contentType: preview.mimeType,
        upsert: true,
      });
    if (uploadError) return null;

    await serviceClient
      .from('uploads')
      .update({ preview_path: previewPath, preview_status: 'ready' })
      .eq('id', candidate.id);

    return previewPath;
  } catch (err) {
    logger.warn('On-demand watermarked preview generation failed', {
      eventId,
      uploadId: candidate.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/**
 * Checks whether an external face recognition provider (AWS Rekognition)
 * is configured in the current environment.
 */
export function isFaceMatchingConfigured(): boolean {
  return isRekognitionConfigured();
}

/**
 * Matches a guest selfie against an event's AWS Rekognition face collection,
 * resolves matched uploads scoped strictly to the requested event, and signs
 * ONLY watermarked preview URLs from the private event-previews bucket.
 */
export async function searchEventFaces(request: FaceSearchRequest): Promise<FaceSearchOutcome> {
  if (!isFaceMatchingConfigured()) {
    return { status: 'provider_unconfigured', matches: [] };
  }

  const searchResult = await searchCollectionFacesBySelfie({
    eventId: request.eventId,
    selfieBytes: request.selfieBytes,
    mimeType: request.mimeType,
  });

  if (searchResult.kind === 'no_face_in_selfie') {
    return { status: 'no_face_detected', matches: [] };
  }

  if (searchResult.kind === 'collection_empty' || searchResult.matches.length === 0) {
    return { status: 'ok', matches: [] };
  }

  const similarityByFaceId = new Map<string, SelfieFaceMatch>();
  for (const match of searchResult.matches) {
    const existing = similarityByFaceId.get(match.rekognitionFaceId);
    if (!existing || match.similarity > existing.similarity) {
      similarityByFaceId.set(match.rekognitionFaceId, match);
    }
  }

  const faceIds = Array.from(similarityByFaceId.keys());
  const serviceClient = createServiceRoleClient();

  const { data: faceRows, error: facesError } = await serviceClient
    .from('faces')
    .select(
      'upload_id, rekognition_face_id, uploads(id, file_url, storage_path, preview_path, preview_status, file_type)'
    )
    .eq('event_id', request.eventId)
    .in('rekognition_face_id', faceIds);

  if (facesError) {
    logger.error('Failed to resolve matched faces from database', {
      eventId: request.eventId,
      error: facesError.message,
    });
    throw new Error('Failed to resolve matched event photos');
  }

  const byUploadId = new Map<string, PendingMatchCandidate>();
  const resolvedFaceIds = new Set<string>();

  for (const row of (faceRows ?? []) as unknown as FaceJoinRow[]) {
    const match = similarityByFaceId.get(row.rekognition_face_id);
    if (!match) continue;
    const upload = resolveJoinedUpload(row.uploads);
    if (!upload) continue;

    resolvedFaceIds.add(row.rekognition_face_id);
    upsertBestCandidate(byUploadId, upload, match.similarity);
  }

  // Fallback for faces indexed under ExternalImageId (upload UUID) if a face row is absent.
  const fallbackSimilarityByUploadId = new Map<string, number>();
  for (const match of Array.from(similarityByFaceId.values())) {
    if (resolvedFaceIds.has(match.rekognitionFaceId)) continue;
    const candidateId = match.externalImageId?.trim();
    if (!isValidUuid(candidateId)) continue;

    const normalizedId = candidateId.toLowerCase();
    const prev = fallbackSimilarityByUploadId.get(normalizedId);
    if (prev === undefined || match.similarity > prev) {
      fallbackSimilarityByUploadId.set(normalizedId, match.similarity);
    }
  }

  if (fallbackSimilarityByUploadId.size > 0) {
    const fallbackUploadIds = Array.from(fallbackSimilarityByUploadId.keys());
    const { data: fallbackUploads, error: uploadsError } = await serviceClient
      .from('uploads')
      .select('id, file_url, storage_path, preview_path, preview_status, file_type')
      .eq('event_id', request.eventId)
      .in('id', fallbackUploadIds);

    if (uploadsError) {
      logger.error('Failed to resolve fallback uploads from ExternalImageId', {
        eventId: request.eventId,
        error: uploadsError.message,
      });
      throw new Error('Failed to resolve matched event photos');
    }

    for (const upload of fallbackUploads ?? []) {
      const similarity = fallbackSimilarityByUploadId.get(upload.id.toLowerCase());
      if (similarity === undefined) continue;
      upsertBestCandidate(byUploadId, upload, similarity);
    }
  }

  const orderedCandidates = Array.from(byUploadId.values()).sort(
    (a, b) => b.confidence - a.confidence
  );

  // Best-effort on-demand preview generation for legacy images that have not been backfilled yet.
  const missingPreviewCandidates = orderedCandidates
    .filter((c) => !c.isVideo && !c.previewReady && Boolean(c.storagePath))
    .slice(0, MAX_ON_DEMAND_PREVIEWS_PER_SEARCH);

  if (missingPreviewCandidates.length > 0) {
    const watermarkOptions = await resolveEventWatermarkOptions(request.eventId, serviceClient);
    for (let i = 0; i < missingPreviewCandidates.length; i += ON_DEMAND_PREVIEW_CONCURRENCY) {
      const slice = missingPreviewCandidates.slice(i, i + ON_DEMAND_PREVIEW_CONCURRENCY);
      const results = await Promise.all(
        slice.map((candidate) =>
          generateMissingPreviewOnDemand(
            request.eventId,
            candidate,
            watermarkOptions,
            serviceClient
          )
        )
      );
      results.forEach((generatedPath, idx) => {
        if (generatedPath) {
          slice[idx].previewPath = generatedPath;
          slice[idx].previewReady = true;
        }
      });
    }
  }

  const readyPreviewPaths = orderedCandidates
    .filter((c) => !c.isVideo && c.previewReady && c.previewPath)
    .map((c) => c.previewPath as string);

  const signedPreviews =
    readyPreviewPaths.length > 0
      ? await signWatermarkedPreviewUrls(readyPreviewPaths, undefined, serviceClient)
      : new Map<string, string>();

  // Never sign or return original event-uploads URLs for guest matches.
  const matches: FaceMatchItem[] = orderedCandidates.map((candidate) => {
    const signedUrl =
      !candidate.isVideo && candidate.previewPath
        ? signedPreviews.get(candidate.previewPath) ?? ''
        : '';
    return {
      id: candidate.id,
      url: signedUrl,
      confidence: candidate.confidence,
      isVideo: candidate.isVideo,
      previewAvailable: signedUrl.length > 0,
    };
  });

  return { status: 'ok', matches };
}
