import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { isFaceMatchingConfigured } from '@/lib/face-matching';
import { inngest, uploadDeletedEvent } from '@/lib/inngest/client';
import { deleteCollectionFaces } from '@/lib/rekognition';
import { isValidUuid } from '@/lib/upload-validation';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { EVENT_PREVIEWS_BUCKET, EVENT_UPLOADS_BUCKET } from '@/lib/storage-buckets';
import { extractStorageObjectPath } from '@/lib/uploads-api';
import { logger } from '@/lib/logger';

/**
 * Deletes an uploaded media record (enforced by RLS for event ownership), removes its
 * binary object from Supabase Storage, and schedules AWS Rekognition face cleanup.
 */
export async function DELETE(
  _request: NextRequest,
  context: { params: { id: string } }
) {
  try {
    const auth = await requireRole(['organizer', 'admin']);
    if (!auth.ok) {
      return auth.response;
    }

    const id = context.params?.id?.trim();
    if (!isValidUuid(id)) {
      return jsonError('Invalid upload ID', 400);
    }

    // Read face IDs with the caller's RLS-enforced client before deletion cascades public.faces.
    let faceIdsFromFacesTable: string[] = [];
    try {
      const { data: faceRows, error: facesReadError } = await auth.ctx.supabase
        .from('faces')
        .select('rekognition_face_id')
        .eq('upload_id', id);

      if (!facesReadError && Array.isArray(faceRows)) {
        faceIdsFromFacesTable = faceRows
          .map((row) => row.rekognition_face_id)
          .filter((faceId): faceId is string => typeof faceId === 'string' && faceId.trim().length > 0);
      }
    } catch {
      // Fall back to faces_detected returned by the delete query below.
    }

    const { data: deletedRow, error: deleteError } = await auth.ctx.supabase
      .from('uploads')
      .delete()
      .eq('id', id)
      .select('id, event_id, file_url, storage_path, preview_path, faces_detected')
      .maybeSingle();

    if (deleteError) {
      logger.error('Failed to delete upload row', {
        route: 'DELETE /api/uploads/[id]',
        uploadId: id,
        error: deleteError.message,
      });
      return jsonError('Failed to delete media file', 500);
    }

    if (!deletedRow) {
      return jsonError('Media file not found', 404);
    }

    const storagePath = deletedRow.storage_path || extractStorageObjectPath(deletedRow.file_url);
    const previewPath = deletedRow.preview_path || null;

    if (storagePath || previewPath) {
      try {
        const serviceClient = createServiceRoleClient();
        if (storagePath) {
          const { error: storageError } = await serviceClient.storage
            .from(EVENT_UPLOADS_BUCKET)
            .remove([storagePath]);
          if (storageError) {
            logger.warn('Upload row deleted but original storage object removal failed', {
              route: 'DELETE /api/uploads/[id]',
              uploadId: deletedRow.id,
              storagePath,
              error: storageError.message,
            });
          }
        }
        if (previewPath) {
          const { error: previewError } = await serviceClient.storage
            .from(EVENT_PREVIEWS_BUCKET)
            .remove([previewPath]);
          if (previewError) {
            logger.warn('Upload row deleted but preview storage object removal failed', {
              route: 'DELETE /api/uploads/[id]',
              uploadId: deletedRow.id,
              previewPath,
              error: previewError.message,
            });
          }
        }
      } catch (storageErr) {
        logger.warn('Upload row deleted but storage client failed', {
          route: 'DELETE /api/uploads/[id]',
          uploadId: deletedRow.id,
          error: storageErr instanceof Error ? storageErr.message : String(storageErr),
        });
      }
    }

    const fallbackFaceIds = Array.isArray(deletedRow.faces_detected)
      ? deletedRow.faces_detected.filter(
          (faceId): faceId is string => typeof faceId === 'string' && faceId.trim().length > 0
        )
      : [];
    const rekognitionFaceIds = Array.from(new Set([...faceIdsFromFacesTable, ...fallbackFaceIds]));

    if (rekognitionFaceIds.length > 0) {
      try {
        await inngest.send(
          uploadDeletedEvent.create({
            uploadId: deletedRow.id,
            eventId: deletedRow.event_id,
            rekognitionFaceIds,
          })
        );
      } catch (inngestErr) {
        logger.warn('Failed to enqueue face cleanup job; attempting direct cleanup', {
          route: 'DELETE /api/uploads/[id]',
          uploadId: deletedRow.id,
          eventId: deletedRow.event_id,
          error: inngestErr instanceof Error ? inngestErr.message : String(inngestErr),
        });

        if (isFaceMatchingConfigured()) {
          try {
            await deleteCollectionFaces(deletedRow.event_id, rekognitionFaceIds);
          } catch (rekognitionErr) {
            logger.warn('Direct Rekognition face cleanup fallback failed', {
              route: 'DELETE /api/uploads/[id]',
              uploadId: deletedRow.id,
              eventId: deletedRow.event_id,
              error:
                rekognitionErr instanceof Error
                  ? rekognitionErr.message
                  : String(rekognitionErr),
            });
          }
        }
      }
    }

    return NextResponse.json({ deleted: true, id: deletedRow.id });
  } catch (error) {
    logger.error('Unexpected error deleting upload', {
      route: 'DELETE /api/uploads/[id]',
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonError('Failed to delete media file', 500);
  }
}
