import { NonRetriableError } from 'inngest';
import {
  inngest,
  previewsRegenerateRequestedEvent,
  uploadCreatedEvent,
  type PreviewsRegenerateRequestedEventData,
  type UploadCreatedEventData,
} from '@/lib/inngest/client';
import { logger } from '@/lib/logger';
import { EVENT_PREVIEWS_BUCKET, EVENT_UPLOADS_BUCKET } from '@/lib/storage-buckets';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { isValidUuid, validateMediaFileBytes } from '@/lib/upload-validation';
import { extractStorageObjectPath } from '@/lib/uploads-api';
import {
  buildSafePreviewStoragePath,
  generateWatermarkedPreview,
  resolveEventWatermarkOptions,
} from '@/lib/watermark';

const MAX_REGENERATE_BATCH_SIZE = 200;

interface PreviewStepRunner {
  run: <T>(id: string, fn: () => Promise<T> | T) => Promise<T>;
  sendEvent: (id: string, events: unknown) => Promise<unknown>;
}

type ClaimPreviewOutcome =
  | {
      action: 'skip';
      reason: 'upload_not_found' | 'already_ready' | 'video';
    }
  | { action: 'process'; storagePath: string };

function isVideoFileType(fileType: string | null | undefined): boolean {
  const normalized = (fileType ?? '').toLowerCase();
  return normalized === 'video' || normalized.startsWith('video/');
}

/**
 * Generates and stores a watermarked preview in event-previews for a newly uploaded image
 * if inline generation was deferred or failed. Safe to retry idempotently.
 */
export async function handleGenerateUploadPreview({
  event,
  step,
}: {
  event: { data: UploadCreatedEventData };
  step: Pick<PreviewStepRunner, 'run'>;
}): Promise<{ status: string; previewPath?: string; reason?: string }> {
  const { uploadId, eventId } = event.data;

  if (!isValidUuid(uploadId) || !isValidUuid(eventId)) {
    throw new NonRetriableError('Invalid uploadId or eventId for preview generation');
  }

  const claim = await step.run<ClaimPreviewOutcome>('claim-upload-for-preview', async () => {
    const serviceClient = createServiceRoleClient();
    const { data: upload, error: fetchError } = await serviceClient
      .from('uploads')
      .select('id, event_id, storage_path, file_url, file_type, preview_status, preview_path')
      .eq('id', uploadId)
      .eq('event_id', eventId)
      .maybeSingle();

    if (fetchError) {
      throw new Error(`Failed to fetch upload record: ${fetchError.message}`);
    }
    if (!upload) {
      return { action: 'skip', reason: 'upload_not_found' };
    }
    if (upload.preview_status === 'ready' && upload.preview_path) {
      return { action: 'skip', reason: 'already_ready' };
    }
    if (isVideoFileType(upload.file_type)) {
      const { error: skipError } = await serviceClient
        .from('uploads')
        .update({ preview_status: 'skipped' })
        .eq('id', uploadId);
      if (skipError) {
        throw new Error(`Failed to mark video preview as skipped: ${skipError.message}`);
      }
      return { action: 'skip', reason: 'video' };
    }

    const storagePath = upload.storage_path || extractStorageObjectPath(upload.file_url);
    if (!storagePath) {
      throw new NonRetriableError('Could not resolve storage object path for upload');
    }

    const { error: claimError } = await serviceClient
      .from('uploads')
      .update({ preview_status: 'processing' })
      .eq('id', uploadId);
    if (claimError) {
      throw new Error(`Failed to mark upload preview as processing: ${claimError.message}`);
    }

    return { action: 'process', storagePath };
  });

  if (claim.action === 'skip') {
    return { status: 'skipped', reason: claim.reason };
  }

  const rendered = await step.run<{ previewPath: string }>('generate-and-store-preview', async () => {
    const serviceClient = createServiceRoleClient();
    const { data: blob, error: downloadError } = await serviceClient.storage
      .from(EVENT_UPLOADS_BUCKET)
      .download(claim.storagePath);

    if (downloadError || !blob) {
      throw new Error(
        `Failed to download original upload from storage: ${downloadError?.message ?? 'missing file'}`
      );
    }

    const imageBytes = new Uint8Array(await blob.arrayBuffer());
    const validated = validateMediaFileBytes(imageBytes);
    if (!validated.ok || validated.mediaType !== 'image') {
      throw new NonRetriableError(
        validated.ok
          ? 'Only image uploads support watermarked preview generation'
          : `Invalid image bytes: ${validated.reason}`
      );
    }

    const watermarkOptions = await resolveEventWatermarkOptions(eventId, serviceClient);
    const preview = await generateWatermarkedPreview(
      imageBytes,
      validated.mimeType,
      watermarkOptions
    );
    const previewPath = buildSafePreviewStoragePath(eventId, uploadId);

    const { error: uploadError } = await serviceClient.storage
      .from(EVENT_PREVIEWS_BUCKET)
      .upload(previewPath, preview.bytes, {
        contentType: preview.mimeType,
        upsert: true,
      });

    if (uploadError) {
      throw new Error(`Failed to store watermarked preview: ${uploadError.message}`);
    }

    return { previewPath };
  });

  await step.run('mark-preview-ready', async () => {
    const serviceClient = createServiceRoleClient();
    const { error: updateError } = await serviceClient
      .from('uploads')
      .update({
        preview_path: rendered.previewPath,
        preview_status: 'ready',
      })
      .eq('id', uploadId);

    if (updateError) {
      throw new Error(`Failed to finalize upload preview status: ${updateError.message}`);
    }
  });

  return { status: 'ready', previewPath: rendered.previewPath };
}

/**
 * Marks preview_status as failed after all background preview retries are exhausted.
 */
export async function handleGenerateUploadPreviewFailure({
  event,
  error,
}: {
  event: { data: { event?: { data?: Partial<UploadCreatedEventData> } } };
  error: Error;
}): Promise<void> {
  const originalData = event.data?.event?.data;
  const uploadId = originalData?.uploadId;
  const eventId = originalData?.eventId;

  logger.error('Preview generation job exhausted retries', {
    uploadId: uploadId ?? null,
    eventId: eventId ?? null,
    error: error instanceof Error ? error.message : String(error),
  });

  if (!isValidUuid(uploadId)) return;

  try {
    const serviceClient = createServiceRoleClient();
    await serviceClient
      .from('uploads')
      .update({ preview_status: 'failed' })
      .eq('id', uploadId);
  } catch (updateErr) {
    logger.error('Failed to record preview generation failure status', {
      uploadId,
      eventId: eventId ?? null,
      error: updateErr instanceof Error ? updateErr.message : String(updateErr),
    });
  }
}

/**
 * Fans out preview generation jobs for pending/failed (or all) image uploads of an event
 * or organizer after watermark settings change.
 */
export async function handleRegenerateEventPreviews({
  event,
  step,
}: {
  event: { data: PreviewsRegenerateRequestedEventData };
  step: PreviewStepRunner;
}): Promise<{ queued: number }> {
  const { eventId, organizerId, onlyPendingOrFailed = false } = event.data;

  if (eventId !== undefined && eventId !== '' && !isValidUuid(eventId)) {
    throw new NonRetriableError('Invalid eventId for preview regeneration');
  }
  if (organizerId !== undefined && organizerId !== '' && !isValidUuid(organizerId)) {
    throw new NonRetriableError('Invalid organizerId for preview regeneration');
  }

  const targetUploads = await step.run('find-uploads-for-preview-regeneration', async () => {
    const serviceClient = createServiceRoleClient();
    let eventIds: string[] | null = eventId ? [eventId] : null;

    if (!eventIds && organizerId) {
      const { data: orgEvents, error: orgEventsError } = await serviceClient
        .from('events')
        .select('id')
        .eq('organizer_id', organizerId);
      if (orgEventsError) {
        throw new Error(`Failed to resolve organizer events: ${orgEventsError.message}`);
      }
      eventIds = (orgEvents ?? []).map((row) => row.id);
      if (eventIds.length === 0) return [];
    }

    let query = serviceClient
      .from('uploads')
      .select('id, event_id')
      .eq('file_type', 'image')
      .order('created_at', { ascending: true })
      .limit(MAX_REGENERATE_BATCH_SIZE);

    if (eventIds) {
      query = query.in('event_id', eventIds);
    }
    if (onlyPendingOrFailed) {
      query = query.in('preview_status', ['pending', 'failed']);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to query uploads for preview regeneration: ${error.message}`);
    }

    const rows = data ?? [];
    if (!onlyPendingOrFailed && rows.length > 0) {
      const ids = rows.map((row) => row.id);
      await serviceClient
        .from('uploads')
        .update({ preview_status: 'pending' })
        .in('id', ids);
    }

    return rows;
  });

  if (targetUploads.length === 0) {
    return { queued: 0 };
  }

  const events = targetUploads.map((row) =>
    uploadCreatedEvent.create({
      uploadId: row.id,
      eventId: row.event_id,
    })
  );

  await step.sendEvent('queue-preview-generation', events);
  return { queued: events.length };
}

export const generateUploadPreviewFn = inngest.createFunction(
  {
    id: 'generate-upload-preview',
    name: 'Generate Watermarked Upload Preview',
    triggers: [uploadCreatedEvent],
    idempotency: 'event.data.uploadId',
    concurrency: { limit: 5 },
    retries: 3,
    onFailure: handleGenerateUploadPreviewFailure,
  },
  handleGenerateUploadPreview
);

export const regenerateEventPreviewsFn = inngest.createFunction(
  {
    id: 'regenerate-event-previews',
    name: 'Regenerate Watermarked Event Previews',
    triggers: [previewsRegenerateRequestedEvent],
    retries: 2,
  },
  handleRegenerateEventPreviews
);
