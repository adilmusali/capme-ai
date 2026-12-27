import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { isValidUuid } from '@/lib/upload-validation';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';

const BUCKET_ID = 'event-uploads';

/**
 * Extracts the storage object key inside the event-uploads bucket from a stored file URL.
 */
function extractStorageObjectPath(fileUrl: string): string | null {
  if (!fileUrl) return null;
  try {
    const pathname = new URL(fileUrl).pathname;
    const marker = `/${BUCKET_ID}/`;
    const idx = pathname.indexOf(marker);
    if (idx < 0) return null;
    const rawPath = decodeURIComponent(pathname.slice(idx + marker.length)).trim();
    if (!rawPath || rawPath.startsWith('/') || rawPath.includes('..')) {
      return null;
    }
    return rawPath;
  } catch {
    return null;
  }
}

/**
 * Deletes an uploaded media record (enforced by RLS for event ownership) and cleans up
 * its binary object from Supabase Storage.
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

    const { data: deletedRow, error: deleteError } = await auth.ctx.supabase
      .from('uploads')
      .delete()
      .eq('id', id)
      .select('id, event_id, file_url')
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

    const storagePath = extractStorageObjectPath(deletedRow.file_url);
    if (storagePath) {
      try {
        const serviceClient = createServiceRoleClient();
        const { error: storageError } = await serviceClient.storage
          .from(BUCKET_ID)
          .remove([storagePath]);
        if (storageError) {
          logger.warn('Upload row deleted but storage object removal failed', {
            route: 'DELETE /api/uploads/[id]',
            uploadId: deletedRow.id,
            storagePath,
            error: storageError.message,
          });
        }
      } catch (storageErr) {
        logger.warn('Upload row deleted but storage client failed', {
          route: 'DELETE /api/uploads/[id]',
          uploadId: deletedRow.id,
          error: storageErr instanceof Error ? storageErr.message : String(storageErr),
        });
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
