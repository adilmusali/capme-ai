import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { isFaceMatchingConfigured } from '@/lib/face-matching';
import { logger } from '@/lib/logger';
import { resolveUploadStoragePath, signOriginalUploadUrls } from '@/lib/storage-urls';
import type { FaceBoundingBox, IndexedFaceRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const querySchema = z.object({
  eventId: z.string().uuid('Invalid eventId').optional(),
  status: z.enum(['pending', 'processing', 'indexed', 'skipped', 'failed']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(60),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});

interface JoinedUploadRow {
  file_url: string;
  storage_path?: string | null;
  file_type: string;
  indexing_status: string;
}

interface JoinedEventRow {
  name: string;
}

interface FaceListRow {
  id: string;
  event_id: string;
  upload_id: string;
  rekognition_collection_id: string;
  rekognition_face_id: string;
  rekognition_image_id: string | null;
  bounding_box: unknown;
  confidence: number;
  created_at: string;
  uploads: JoinedUploadRow | JoinedUploadRow[] | null;
  events: JoinedEventRow | JoinedEventRow[] | null;
}

function firstJoined<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

function clampUnit(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.min(1, Math.max(0, num));
}

function normalizeBoundingBox(value: unknown): FaceBoundingBox {
  if (!value || typeof value !== 'object') {
    return { width: 0, height: 0, left: 0, top: 0 };
  }
  const box = value as Record<string, unknown>;
  return {
    width: clampUnit(box.width),
    height: clampUnit(box.height),
    left: clampUnit(box.left),
    top: clampUnit(box.top),
  };
}

function filenameFromPathOrUrl(value: string): string {
  if (!value) return 'file';
  try {
    const pathname = value.includes('://') ? new URL(value).pathname : value;
    const last = pathname.split('/').pop();
    return last && last.length > 0 ? decodeURIComponent(last) : 'file';
  } catch {
    return 'file';
  }
}

/**
 * Admin-only endpoint returning paginated AWS Rekognition face detections and
 * lightweight pipeline counts via the caller's RLS-enforced Supabase client.
 */
export async function GET(request: NextRequest) {
  const auth = await requireRole(['admin']);
  if (!auth.ok) {
    return auth.response;
  }

  const sp = request.nextUrl.searchParams;
  const rawEventId = sp.get('eventId')?.trim();
  const rawStatus = sp.get('status')?.trim();

  const parsed = querySchema.safeParse({
    eventId: rawEventId && rawEventId !== 'all' ? rawEventId : undefined,
    status: rawStatus && rawStatus !== 'all' ? rawStatus : undefined,
    limit: sp.get('limit') ?? undefined,
    offset: sp.get('offset') ?? undefined,
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid query parameters';
    return jsonError(firstIssue, 400);
  }

  const { eventId, status, limit, offset } = parsed.data;
  const supabase = auth.ctx.supabase;

  try {
    const uploadRelation = status
      ? 'uploads!inner(file_url, storage_path, file_type, indexing_status)'
      : 'uploads(file_url, storage_path, file_type, indexing_status)';

    let facesQuery = supabase
      .from('faces')
      .select(
        `id, event_id, upload_id, rekognition_collection_id, rekognition_face_id, rekognition_image_id, bounding_box, confidence, created_at, ${uploadRelation}, events(name)`,
        { count: 'exact' }
      )
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (eventId) {
      facesQuery = facesQuery.eq('event_id', eventId);
    }
    if (status) {
      facesQuery = facesQuery.eq('uploads.indexing_status', status);
    }

    let totalFacesCountQuery = supabase
      .from('faces')
      .select('id', { count: 'exact', head: true });
    let indexedMediaCountQuery = supabase
      .from('uploads')
      .select('id', { count: 'exact', head: true })
      .eq('file_type', 'image')
      .eq('indexing_status', 'indexed');
    let pendingMediaCountQuery = supabase
      .from('uploads')
      .select('id', { count: 'exact', head: true })
      .eq('file_type', 'image')
      .in('indexing_status', ['pending', 'processing']);
    let failedMediaCountQuery = supabase
      .from('uploads')
      .select('id', { count: 'exact', head: true })
      .eq('file_type', 'image')
      .eq('indexing_status', 'failed');

    if (eventId) {
      totalFacesCountQuery = totalFacesCountQuery.eq('event_id', eventId);
      indexedMediaCountQuery = indexedMediaCountQuery.eq('event_id', eventId);
      pendingMediaCountQuery = pendingMediaCountQuery.eq('event_id', eventId);
      failedMediaCountQuery = failedMediaCountQuery.eq('event_id', eventId);
    }

    const [
      facesResult,
      totalFacesResult,
      indexedMediaResult,
      pendingMediaResult,
      failedMediaResult,
    ] = await Promise.all([
      facesQuery,
      totalFacesCountQuery,
      indexedMediaCountQuery,
      pendingMediaCountQuery,
      failedMediaCountQuery,
    ]);

    if (facesResult.error) {
      logger.error('Failed to load admin face library rows', {
        route: 'GET /api/admin/faces',
        eventId: eventId ?? null,
        error: facesResult.error.message,
      });
      return jsonError('Failed to load face library', 500);
    }

    const rows = (facesResult.data ?? []) as unknown as FaceListRow[];

    const storagePaths: string[] = [];
    for (const row of rows) {
      const upload = firstJoined(row.uploads);
      const storagePath = upload ? resolveUploadStoragePath(upload) : null;
      if (storagePath) {
        storagePaths.push(storagePath);
      }
    }

    let signedUrls = new Map<string, string>();
    if (storagePaths.length > 0) {
      try {
        signedUrls = await signOriginalUploadUrls(storagePaths);
      } catch (signErr) {
        logger.warn('Failed to sign admin face media URLs; falling back to stored file_url', {
          route: 'GET /api/admin/faces',
          count: storagePaths.length,
          error: signErr instanceof Error ? signErr.message : String(signErr),
        });
      }
    }

    const faces: IndexedFaceRecord[] = rows.map((row) => {
      const upload = firstJoined(row.uploads);
      const event = firstJoined(row.events);
      const storagePath = upload ? resolveUploadStoragePath(upload) : null;
      const signedUrl = storagePath ? signedUrls.get(storagePath) : undefined;
      const mediaUrl = signedUrl ?? upload?.file_url ?? '';

      return {
        id: row.id,
        eventId: row.event_id,
        eventName: event?.name ?? '',
        uploadId: row.upload_id,
        mediaUrl,
        mediaFilename: filenameFromPathOrUrl(storagePath || upload?.file_url || ''),
        rekognitionCollectionId: row.rekognition_collection_id,
        rekognitionFaceId: row.rekognition_face_id,
        rekognitionImageId: row.rekognition_image_id ?? null,
        boundingBox: normalizeBoundingBox(row.bounding_box),
        confidence: Number.isFinite(Number(row.confidence)) ? Number(row.confidence) : 0,
        createdAt: row.created_at ?? '',
      };
    });

    const filteredTotal = facesResult.count ?? faces.length;

    return NextResponse.json({
      faces,
      pagination: {
        limit,
        offset,
        total: filteredTotal,
        hasMore: offset + faces.length < filteredTotal,
      },
      summary: {
        totalFaces: totalFacesResult.count ?? 0,
        indexedMediaCount: indexedMediaResult.count ?? 0,
        pendingMediaCount: pendingMediaResult.count ?? 0,
        failedMediaCount: failedMediaResult.count ?? 0,
      },
      providerConfigured: isFaceMatchingConfigured(),
    });
  } catch (error) {
    logger.error('Unexpected error loading admin face library', {
      route: 'GET /api/admin/faces',
      eventId: eventId ?? null,
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonError('Failed to load face library', 500);
  }
}
