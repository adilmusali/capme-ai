import { isRekognitionConfigured } from '@/lib/env';
import { logger } from '@/lib/logger';
import { searchCollectionFacesBySelfie, type SelfieFaceMatch } from '@/lib/rekognition';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { isValidUuid, type AllowedMediaMime } from '@/lib/upload-validation';

export interface FaceMatchItem {
  id: string;
  url: string;
  confidence: number;
  isVideo: boolean;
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
  file_url: string;
  file_type: string;
}

interface FaceJoinRow {
  upload_id: string;
  rekognition_face_id: string;
  uploads: JoinedUpload | JoinedUpload[] | null;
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

function upsertBestMatch(
  byUploadId: Map<string, FaceMatchItem>,
  upload: JoinedUpload,
  similarity: number
): void {
  if (!upload.file_url) return;
  const confidence = clampConfidence(similarity);
  const existing = byUploadId.get(upload.id);
  if (!existing || confidence > existing.confidence) {
    byUploadId.set(upload.id, {
      id: upload.id,
      url: upload.file_url,
      confidence,
      isVideo: isVideoType(upload.file_type),
    });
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
 * resolves matched face IDs to uploads scoped strictly to the requested event,
 * deduplicates multiple face matches per upload (keeping the highest similarity),
 * and returns matches ordered from highest to lowest confidence.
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
    .select('upload_id, rekognition_face_id, uploads(id, file_url, file_type)')
    .eq('event_id', request.eventId)
    .in('rekognition_face_id', faceIds);

  if (facesError) {
    logger.error('Failed to resolve matched faces from database', {
      eventId: request.eventId,
      error: facesError.message,
    });
    throw new Error('Failed to resolve matched event photos');
  }

  const byUploadId = new Map<string, FaceMatchItem>();
  const resolvedFaceIds = new Set<string>();

  for (const row of (faceRows ?? []) as unknown as FaceJoinRow[]) {
    const match = similarityByFaceId.get(row.rekognition_face_id);
    if (!match) continue;
    const upload = resolveJoinedUpload(row.uploads);
    if (!upload) continue;

    resolvedFaceIds.add(row.rekognition_face_id);
    upsertBestMatch(byUploadId, upload, match.similarity);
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
      .select('id, file_url, file_type')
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
      upsertBestMatch(byUploadId, upload, similarity);
    }
  }

  const matches = Array.from(byUploadId.values()).sort((a, b) => b.confidence - a.confidence);
  return { status: 'ok', matches };
}
