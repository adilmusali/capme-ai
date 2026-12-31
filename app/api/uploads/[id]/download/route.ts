import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';
import { resolveUploadStoragePath, signOriginalDownloadUrl } from '@/lib/storage-urls';
import { isValidUuid } from '@/lib/upload-validation';

export const dynamic = 'force-dynamic';

function filenameFromStoragePath(storagePath: string, uploadId: string): string {
  const last = storagePath.split('/').pop()?.trim();
  if (last && last.length > 0) {
    return last.replace(/[^a-zA-Z0-9._-]/g, '_');
  }
  return `media-${uploadId.slice(0, 8)}`;
}

/**
 * Redirects an authenticated active organizer (for their own event) or admin
 * to a short-lived signed download URL for an original upload in event-uploads.
 */
export async function GET(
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

    // RLS on public.uploads guarantees organizers can only read uploads for their own events.
    const { data: upload, error: fetchError } = await auth.ctx.supabase
      .from('uploads')
      .select('id, storage_path, file_url')
      .eq('id', id)
      .maybeSingle();

    if (fetchError) {
      logger.error('Failed to look up upload for download', {
        route: 'GET /api/uploads/[id]/download',
        uploadId: id,
        error: fetchError.message,
      });
      return jsonError('Failed to prepare download', 500);
    }

    if (!upload) {
      return jsonError('Media file not found', 404);
    }

    const storagePath = resolveUploadStoragePath(upload);
    if (!storagePath) {
      return jsonError('Media file path could not be resolved', 404);
    }

    const filename = filenameFromStoragePath(storagePath, upload.id);
    const signedUrl = await signOriginalDownloadUrl(storagePath, filename);
    if (!signedUrl) {
      return jsonError('Failed to generate download link', 502);
    }

    return NextResponse.redirect(signedUrl, {
      status: 302,
      headers: {
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    logger.error('Unexpected error preparing upload download', {
      route: 'GET /api/uploads/[id]/download',
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonError('Failed to prepare download', 500);
  }
}
