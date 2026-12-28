import type { SupabaseClient } from '@supabase/supabase-js';
import type { MediaFile, UploadIndexingStatus } from '@/lib/types';
import type { Database } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import {
  buildSafeStoragePath,
  type AllowedMediaExt,
  type AllowedMediaMime,
} from '@/lib/upload-validation';
import { isUploadPolicyErrorCode, type UploadPolicyErrorCode } from '@/lib/upload-policy-codes';

export const EVENT_UPLOADS_BUCKET = 'event-uploads';

const UPLOAD_INDEXING_STATUSES: readonly UploadIndexingStatus[] = [
  'pending',
  'processing',
  'indexed',
  'skipped',
  'failed',
];

const UPLOAD_SELECT_COLUMNS =
  'id, event_id, file_url, file_type, faces_detected, uploader_name, indexing_status, created_at';

type UploadRowBase = Pick<
  Database['public']['Tables']['uploads']['Row'],
  'id' | 'event_id' | 'file_url' | 'file_type' | 'faces_detected' | 'uploader_name' | 'created_at'
> & {
  indexing_status?: UploadIndexingStatus | string | null;
};

type UploadRowWithEvent = UploadRowBase & {
  events?: { name: string } | null;
};

/** Normalizes file_type from the database into image or video. */
function toMediaType(fileType: string | null | undefined): 'image' | 'video' {
  const t = (fileType ?? '').toLowerCase();
  if (t === 'video' || t.startsWith('video/')) return 'video';
  return 'image';
}

/** Validates an indexing_status string from the database. */
function toIndexingStatus(value: string | null | undefined): UploadIndexingStatus | undefined {
  if (!value) return undefined;
  return UPLOAD_INDEXING_STATUSES.includes(value as UploadIndexingStatus)
    ? (value as UploadIndexingStatus)
    : undefined;
}

/** Extracts the file basename from a storage URL for display. */
function filenameFromUrl(fileUrl: string): string {
  try {
    const path = fileUrl.includes('/storage/')
      ? new URL(fileUrl).pathname.split('/').pop() ?? fileUrl
      : fileUrl;
    return path || 'file';
  } catch {
    return 'file';
  }
}

/**
 * Extracts the storage object key inside the event-uploads bucket from a stored file URL.
 * Rejects missing paths, leading slashes, backslashes, null bytes, and traversal segments.
 */
export function extractStorageObjectPath(fileUrl: string): string | null {
  if (!fileUrl) return null;
  try {
    const pathname = new URL(fileUrl).pathname;
    const marker = `/${EVENT_UPLOADS_BUCKET}/`;
    const idx = pathname.indexOf(marker);
    if (idx < 0) return null;

    const rawPath = decodeURIComponent(pathname.slice(idx + marker.length)).trim();
    if (!rawPath || rawPath.startsWith('/') || rawPath.includes('\\') || rawPath.includes('\0')) {
      return null;
    }

    const segments = rawPath.split('/');
    if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
      return null;
    }

    return rawPath;
  } catch {
    return null;
  }
}

/** Maps a database upload row to the MediaFile shape (never exposes uploader_email). */
export function mapRowToMediaFile(row: UploadRowBase, eventName?: string | null): MediaFile {
  const url = row.file_url || '';
  const filename = filenameFromUrl(url);
  const facesDetected = Array.isArray(row.faces_detected) ? row.faces_detected.length : 0;
  const indexingStatus = toIndexingStatus(row.indexing_status);
  return {
    id: row.id,
    filename,
    eventId: row.event_id,
    eventName: eventName ?? '',
    type: toMediaType(row.file_type),
    url,
    uploadDate: row.created_at ?? '',
    facesDetected,
    size: '',
    uploader: row.uploader_name ?? undefined,
    ...(indexingStatus ? { indexingStatus } : {}),
  };
}

/** Validated file bytes and metadata ready to store in Supabase. */
export interface InsertUploadPayload {
  eventId: string;
  file: Buffer | Uint8Array;
  mimeType: AllowedMediaMime;
  ext: AllowedMediaExt;
  uploaderName?: string | null;
  uploaderEmail?: string | null;
}

export type InsertUploadResult =
  | { ok: true; media: MediaFile }
  | { ok: false; policyCode?: UploadPolicyErrorCode; message: string };

function extractTriggerPolicyCode(errorMessage: string | undefined): UploadPolicyErrorCode | undefined {
  if (!errorMessage) return undefined;
  const trimmed = errorMessage.trim();
  if (isUploadPolicyErrorCode(trimmed)) {
    return trimmed;
  }
  const knownCodes: UploadPolicyErrorCode[] = [
    'upload_limit_reached',
    'upload_disabled',
    'upload_expired',
  ];
  return knownCodes.find((code) => trimmed.includes(code));
}

/**
 * Uploads a verified file to Storage and saves its metadata row in public.uploads.
 * If the database insert fails (for example, an upload limit trigger fires), the uploaded
 * file is removed from Storage so orphaned files are not left behind.
 */
export async function insertUploadInSupabase(
  payload: InsertUploadPayload,
  client: SupabaseClient<Database>
): Promise<InsertUploadResult> {
  const path = buildSafeStoragePath(payload.eventId, payload.ext);
  const fileType = payload.mimeType.startsWith('video/') ? 'video' : 'image';

  const { error: uploadError } = await client.storage
    .from(EVENT_UPLOADS_BUCKET)
    .upload(path, payload.file, {
      contentType: payload.mimeType,
      upsert: false,
    });

  if (uploadError) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase storage upload error', { error: uploadError.message });
    }
    return { ok: false, message: 'Failed to store uploaded file' };
  }

  const { data: urlData } = client.storage.from(EVENT_UPLOADS_BUCKET).getPublicUrl(path);
  const fileUrl = urlData.publicUrl;

  const insertRow: Database['public']['Tables']['uploads']['Insert'] = {
    event_id: payload.eventId,
    file_url: fileUrl,
    file_type: fileType,
    faces_detected: [],
    uploader_name: payload.uploaderName ?? null,
    uploader_email: payload.uploaderEmail ?? null,
    indexing_status: fileType === 'video' ? 'skipped' : 'pending',
  };

  const { data: row, error: insertError } = await client
    .from('uploads')
    .insert(insertRow)
    .select(UPLOAD_SELECT_COLUMNS)
    .single();

  if (insertError || !row) {
    // Roll back the storage object so failed inserts never leave orphaned files
    await client.storage.from(EVENT_UPLOADS_BUCKET).remove([path]).catch(() => {});

    const policyCode = extractTriggerPolicyCode(insertError?.message);
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase uploads insert error', { error: insertError?.message });
    }
    return {
      ok: false,
      policyCode,
      message: policyCode ? policyCode : 'Failed to save upload record',
    };
  }

  return { ok: true, media: mapRowToMediaFile(row) };
}

function clampUploadsLimit(limit?: number): number {
  if (typeof limit === 'number' && Number.isFinite(limit)) {
    return Math.min(Math.max(Math.floor(limit), 1), 1000);
  }
  return 500;
}

/**
 * Fetches uploads for a single event using a caller-scoped Supabase client (respects RLS).
 * Excludes uploader_email from the query so guest email addresses are not exposed.
 */
export async function fetchUploadsByEventId(
  eventId: string,
  client: SupabaseClient<Database>,
  limit?: number
): Promise<MediaFile[]> {
  const { data: rows, error } = await client
    .from('uploads')
    .select(
      `
      id,
      event_id,
      file_url,
      file_type,
      faces_detected,
      uploader_name,
      indexing_status,
      created_at,
      events ( name )
    `
    )
    .eq('event_id', eventId)
    .order('created_at', { ascending: false })
    .limit(clampUploadsLimit(limit));

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase fetchUploadsByEventId error', { error: error.message });
    }
    return [];
  }

  return ((rows ?? []) as unknown as UploadRowWithEvent[]).map((r) =>
    mapRowToMediaFile(r, r.events?.name ?? null)
  );
}

/**
 * Fetches uploads across multiple events using a caller-scoped Supabase client (respects RLS).
 */
export async function fetchUploadsForEventIds(
  eventIds: string[],
  client: SupabaseClient<Database>,
  limit?: number
): Promise<MediaFile[]> {
  if (eventIds.length === 0) return [];

  const { data: rows, error } = await client
    .from('uploads')
    .select(
      `
      id,
      event_id,
      file_url,
      file_type,
      faces_detected,
      uploader_name,
      indexing_status,
      created_at,
      events ( name )
    `
    )
    .in('event_id', eventIds)
    .order('created_at', { ascending: false })
    .limit(clampUploadsLimit(limit));

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase fetchUploadsForEventIds error', { error: error.message });
    }
    return [];
  }

  return ((rows ?? []) as unknown as UploadRowWithEvent[]).map((r) =>
    mapRowToMediaFile(r, r.events?.name ?? null)
  );
}
