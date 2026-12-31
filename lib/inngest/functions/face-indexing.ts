import { NonRetriableError } from 'inngest';
import { isFaceMatchingConfigured } from '@/lib/face-matching';
import {
  facesReindexRequestedEvent,
  inngest,
  uploadCreatedEvent,
  uploadDeletedEvent,
  type FacesReindexRequestedEventData,
  type UploadCreatedEventData,
  type UploadDeletedEventData,
} from '@/lib/inngest/client';
import { logger } from '@/lib/logger';
import {
  deleteCollectionFaces,
  indexEventUploadFaces,
  type IndexedFaceDetection,
} from '@/lib/rekognition';
import type { Database } from '@/lib/supabase';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { isValidUuid, validateMediaFileBytes } from '@/lib/upload-validation';
import { EVENT_UPLOADS_BUCKET, extractStorageObjectPath } from '@/lib/uploads-api';

const MAX_INDEXING_ERROR_LENGTH = 300;
const MAX_REINDEX_BATCH_SIZE = 200;

interface IndexingStepRunner {
  run: <T>(id: string, fn: () => Promise<T> | T) => Promise<T>;
  sendEvent: (id: string, events: unknown) => Promise<unknown>;
}

type ClaimUploadOutcome =
  | {
      action: 'skip';
      reason: 'upload_not_found' | 'already_indexed' | 'video' | 'provider_unconfigured';
    }
  | { action: 'process'; fileUrl: string; storagePath: string | null };

interface IndexStepOutput {
  collectionId: string;
  faces: IndexedFaceDetection[];
}

function isVideoFileType(fileType: string | null | undefined): boolean {
  const normalized = (fileType ?? '').toLowerCase();
  return normalized === 'video' || normalized.startsWith('video/');
}

function sanitizeIndexingError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? 'Indexing failed');
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Indexing failed';
  return cleaned.slice(0, MAX_INDEXING_ERROR_LENGTH);
}

/**
 * Step-by-step worker for indexing faces detected in a newly uploaded event image.
 * Safe to retry: skips already-indexed uploads, avoids storing raw image bytes in
 * step state, and upserts face rows idempotently per (event_id, rekognition_face_id).
 */
export async function handleIndexUploadFaces({
  event,
  step,
}: {
  event: { data: UploadCreatedEventData };
  step: Pick<IndexingStepRunner, 'run'>;
}): Promise<{ status: string; faceCount?: number; reason?: string }> {
  const { uploadId, eventId } = event.data;

  if (!isValidUuid(uploadId) || !isValidUuid(eventId)) {
    throw new NonRetriableError('Invalid uploadId or eventId for face indexing');
  }

  const claim = await step.run<ClaimUploadOutcome>('claim-upload-for-indexing', async () => {
    const serviceClient = createServiceRoleClient();
    const { data: upload, error: fetchError } = await serviceClient
      .from('uploads')
      .select('id, event_id, file_url, storage_path, file_type, indexing_status')
      .eq('id', uploadId)
      .eq('event_id', eventId)
      .maybeSingle();

    if (fetchError) {
      throw new Error(`Failed to fetch upload record: ${fetchError.message}`);
    }
    if (!upload) {
      return { action: 'skip', reason: 'upload_not_found' };
    }
    if (upload.indexing_status === 'indexed') {
      return { action: 'skip', reason: 'already_indexed' };
    }
    if (isVideoFileType(upload.file_type)) {
      const { error: skipError } = await serviceClient
        .from('uploads')
        .update({ indexing_status: 'skipped', indexing_error: null })
        .eq('id', uploadId);
      if (skipError) {
        throw new Error(`Failed to mark video upload as skipped: ${skipError.message}`);
      }
      return { action: 'skip', reason: 'video' };
    }
    if (!isFaceMatchingConfigured()) {
      return { action: 'skip', reason: 'provider_unconfigured' };
    }

    const { error: claimError } = await serviceClient
      .from('uploads')
      .update({ indexing_status: 'processing', indexing_error: null })
      .eq('id', uploadId);
    if (claimError) {
      throw new Error(`Failed to mark upload as processing: ${claimError.message}`);
    }

    return { action: 'process', fileUrl: upload.file_url, storagePath: upload.storage_path ?? null };
  });

  if (claim.action === 'skip') {
    return { status: 'skipped', reason: claim.reason };
  }

  const indexOutput = await step.run<IndexStepOutput>('detect-and-index-faces', async () => {
    const storagePath = claim.storagePath || extractStorageObjectPath(claim.fileUrl);
    if (!storagePath) {
      throw new NonRetriableError('Could not resolve storage object path for upload');
    }

    const serviceClient = createServiceRoleClient();
    const { data: blob, error: downloadError } = await serviceClient.storage
      .from(EVENT_UPLOADS_BUCKET)
      .download(storagePath);

    if (downloadError || !blob) {
      throw new Error(
        `Failed to download upload from storage: ${downloadError?.message ?? 'missing file'}`
      );
    }

    const imageBytes = new Uint8Array(await blob.arrayBuffer());
    const validated = validateMediaFileBytes(imageBytes);
    if (!validated.ok || validated.mediaType !== 'image') {
      throw new NonRetriableError(
        validated.ok
          ? 'Only image uploads can be indexed for faces'
          : `Invalid image bytes: ${validated.reason}`
      );
    }

    return indexEventUploadFaces({
      eventId,
      uploadId,
      imageBytes,
      mimeType: validated.mimeType,
    });
  });

  const saved = await step.run('save-indexed-faces', async () => {
    const serviceClient = createServiceRoleClient();
    const faceIds = indexOutput.faces.map((face) => face.rekognitionFaceId);

    if (indexOutput.faces.length > 0) {
      const faceRows: Database['public']['Tables']['faces']['Insert'][] = indexOutput.faces.map(
        (face) => ({
          event_id: eventId,
          upload_id: uploadId,
          rekognition_collection_id: indexOutput.collectionId,
          rekognition_face_id: face.rekognitionFaceId,
          rekognition_image_id: face.rekognitionImageId,
          bounding_box: face.boundingBox,
          confidence: face.confidence,
        })
      );

      const { error: upsertError } = await serviceClient
        .from('faces')
        .upsert(faceRows, { onConflict: 'event_id,rekognition_face_id' });

      if (upsertError) {
        throw new Error(`Failed to save indexed faces: ${upsertError.message}`);
      }
    }

    const { error: updateError } = await serviceClient
      .from('uploads')
      .update({
        faces_detected: faceIds,
        indexing_status: 'indexed',
        indexed_at: new Date().toISOString(),
        indexing_error: null,
      })
      .eq('id', uploadId);

    if (updateError) {
      throw new Error(`Failed to finalize upload indexing status: ${updateError.message}`);
    }

    return { faceCount: faceIds.length };
  });

  return { status: 'indexed', faceCount: saved.faceCount };
}

/**
 * Records a sanitized failure summary on public.uploads after all indexing retries fail.
 */
export async function handleIndexUploadFacesFailure({
  event,
  error,
}: {
  event: { data: { event?: { data?: Partial<UploadCreatedEventData> } } };
  error: Error;
}): Promise<void> {
  const originalData = event.data?.event?.data;
  const uploadId = originalData?.uploadId;
  const eventId = originalData?.eventId;
  const summary = sanitizeIndexingError(error);

  logger.error('Face indexing job exhausted retries', {
    uploadId: uploadId ?? null,
    eventId: eventId ?? null,
    error: summary,
  });

  if (!isValidUuid(uploadId)) return;

  try {
    const serviceClient = createServiceRoleClient();
    await serviceClient
      .from('uploads')
      .update({
        indexing_status: 'failed',
        indexing_error: summary,
      })
      .eq('id', uploadId);
  } catch (updateErr) {
    logger.error('Failed to record face indexing failure status', {
      uploadId,
      eventId: eventId ?? null,
      error: sanitizeIndexingError(updateErr),
    });
  }
}

/**
 * Removes face vectors from AWS Rekognition when an uploaded photo is deleted.
 */
export async function handleCleanupUploadFaces({
  event,
  step,
}: {
  event: { data: UploadDeletedEventData };
  step: Pick<IndexingStepRunner, 'run'>;
}): Promise<{ deletedCount: number }> {
  const { eventId, rekognitionFaceIds } = event.data;
  if (!isValidUuid(eventId) || !Array.isArray(rekognitionFaceIds)) {
    throw new NonRetriableError('Invalid payload for face cleanup');
  }

  const faceIds = rekognitionFaceIds.filter(
    (id): id is string => typeof id === 'string' && id.trim().length > 0
  );
  if (faceIds.length === 0 || !isFaceMatchingConfigured()) {
    return { deletedCount: 0 };
  }

  return step.run('delete-rekognition-faces', async () => {
    return deleteCollectionFaces(eventId, faceIds);
  });
}

/**
 * Finds pending (and optionally failed) image uploads and fans out indexing events.
 */
export async function handleReindexPendingUploads({
  event,
  step,
}: {
  event: { data: FacesReindexRequestedEventData };
  step: IndexingStepRunner;
}): Promise<{ queued: number }> {
  const { eventId, includeFailed = true } = event.data;

  if (eventId !== undefined && eventId !== '' && !isValidUuid(eventId)) {
    throw new NonRetriableError('Invalid eventId for face re-index request');
  }

  const statuses: Array<'pending' | 'failed'> = includeFailed
    ? ['pending', 'failed']
    : ['pending'];

  const pendingUploads = await step.run('find-pending-uploads', async () => {
    const serviceClient = createServiceRoleClient();
    let query = serviceClient
      .from('uploads')
      .select('id, event_id')
      .eq('file_type', 'image')
      .in('indexing_status', statuses)
      .order('created_at', { ascending: true })
      .limit(MAX_REINDEX_BATCH_SIZE);

    if (eventId) {
      query = query.eq('event_id', eventId);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to query pending uploads: ${error.message}`);
    }

    return data ?? [];
  });

  if (pendingUploads.length === 0) {
    return { queued: 0 };
  }

  const events = pendingUploads.map((row) =>
    uploadCreatedEvent.create({
      uploadId: row.id,
      eventId: row.event_id,
    })
  );

  await step.sendEvent('queue-upload-indexing', events);
  return { queued: events.length };
}

export const indexUploadFacesFn = inngest.createFunction(
  {
    id: 'index-upload-faces',
    name: 'Index Upload Faces',
    triggers: [uploadCreatedEvent],
    idempotency: 'event.data.uploadId',
    concurrency: { limit: 5 },
    retries: 3,
    onFailure: handleIndexUploadFacesFailure,
  },
  handleIndexUploadFaces
);

export const cleanupUploadFacesFn = inngest.createFunction(
  {
    id: 'cleanup-upload-faces',
    name: 'Cleanup Deleted Upload Faces',
    triggers: [uploadDeletedEvent],
    retries: 3,
  },
  handleCleanupUploadFaces
);

export const reindexPendingUploadsFn = inngest.createFunction(
  {
    id: 'reindex-pending-uploads',
    name: 'Reindex Pending Uploads',
    triggers: [facesReindexRequestedEvent],
    retries: 2,
  },
  handleReindexPendingUploads
);
