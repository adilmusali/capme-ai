import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/lib/logger';
import {
  CLAIM_ARCHIVE_SIGNED_URL_TTL_SECONDS,
  CLAIM_ARCHIVES_BUCKET,
  EVENT_PREVIEWS_BUCKET,
  EVENT_UPLOADS_BUCKET,
  ORIGINAL_DOWNLOAD_SIGNED_URL_TTL_SECONDS,
  ORIGINAL_MEDIA_SIGNED_URL_TTL_SECONDS,
  WATERMARKED_PREVIEW_SIGNED_URL_TTL_SECONDS,
  type StorageBucketId,
} from '@/lib/storage-buckets';
import type { Database } from '@/lib/supabase';
import { createServiceRoleClient } from '@/lib/supabase/server';

const MAX_SIGNED_URL_BATCH = 100;

function extractLegacyEventUploadPath(fileUrl: string | null | undefined): string | null {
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

/**
 * Resolves the private event-uploads object key from an upload row, preferring
 * the explicit storage_path column and falling back to legacy file_url parsing.
 */
export function resolveUploadStoragePath(row: {
  storage_path?: string | null;
  file_url?: string | null;
}): string | null {
  const explicit = row.storage_path?.trim();
  if (explicit && !explicit.startsWith('/') && !explicit.includes('..') && !explicit.includes('\\')) {
    return explicit;
  }
  return extractLegacyEventUploadPath(row.file_url);
}

/**
 * Batch-signs storage object keys inside a single explicitly named bucket.
 */
async function signBucketUrls(
  bucket: StorageBucketId,
  paths: readonly string[],
  ttlSeconds: number,
  client?: SupabaseClient<Database>
): Promise<Map<string, string>> {
  const uniquePaths = Array.from(
    new Set(paths.map((p) => p.trim()).filter((p) => p.length > 0))
  );
  const signedMap = new Map<string, string>();
  if (uniquePaths.length === 0) {
    return signedMap;
  }

  const serviceClient = client ?? createServiceRoleClient();

  for (let i = 0; i < uniquePaths.length; i += MAX_SIGNED_URL_BATCH) {
    const chunk = uniquePaths.slice(i, i + MAX_SIGNED_URL_BATCH);
    const { data, error } = await serviceClient.storage
      .from(bucket)
      .createSignedUrls(chunk, ttlSeconds);

    if (error) {
      logger.warn('Failed to batch-sign storage URLs', {
        bucket,
        count: chunk.length,
        error: error.message,
      });
      continue;
    }

    for (const item of data ?? []) {
      if (item.path && item.signedUrl && !item.error) {
        signedMap.set(item.path, item.signedUrl);
      }
    }
  }

  return signedMap;
}

/**
 * Batch-signs original media URLs from event-uploads for authenticated organizer/admin views.
 */
export async function signOriginalUploadUrls(
  paths: readonly string[],
  ttlSeconds: number = ORIGINAL_MEDIA_SIGNED_URL_TTL_SECONDS,
  client?: SupabaseClient<Database>
): Promise<Map<string, string>> {
  return signBucketUrls(EVENT_UPLOADS_BUCKET, paths, ttlSeconds, client);
}

/**
 * Signs a single original media download URL from event-uploads with Content-Disposition attachment.
 */
export async function signOriginalDownloadUrl(
  path: string,
  filename: string,
  ttlSeconds: number = ORIGINAL_DOWNLOAD_SIGNED_URL_TTL_SECONDS,
  client?: SupabaseClient<Database>
): Promise<string | null> {
  const cleanPath = path.trim();
  if (!cleanPath) return null;

  const serviceClient = client ?? createServiceRoleClient();
  const { data, error } = await serviceClient.storage
    .from(EVENT_UPLOADS_BUCKET)
    .createSignedUrl(cleanPath, ttlSeconds, { download: filename });

  if (error || !data?.signedUrl) {
    logger.warn('Failed to sign original download URL', {
      bucket: EVENT_UPLOADS_BUCKET,
      error: error?.message ?? 'missing signedUrl',
    });
    return null;
  }

  return data.signedUrl;
}

/**
 * Batch-signs watermarked guest preview URLs strictly from the private event-previews bucket.
 */
export async function signWatermarkedPreviewUrls(
  paths: readonly string[],
  ttlSeconds: number = WATERMARKED_PREVIEW_SIGNED_URL_TTL_SECONDS,
  client?: SupabaseClient<Database>
): Promise<Map<string, string>> {
  return signBucketUrls(EVENT_PREVIEWS_BUCKET, paths, ttlSeconds, client);
}

/**
 * Signs a single paid ZIP archive download URL strictly from the private claim-archives bucket.
 */
export async function signClaimArchiveDownloadUrl(
  path: string,
  filename: string,
  ttlSeconds: number = CLAIM_ARCHIVE_SIGNED_URL_TTL_SECONDS,
  client?: SupabaseClient<Database>
): Promise<string | null> {
  const cleanPath = path.trim();
  if (!cleanPath) return null;

  const serviceClient = client ?? createServiceRoleClient();
  const { data, error } = await serviceClient.storage
    .from(CLAIM_ARCHIVES_BUCKET)
    .createSignedUrl(cleanPath, ttlSeconds, { download: filename });

  if (error || !data?.signedUrl) {
    logger.warn('Failed to sign claim archive download URL', {
      bucket: CLAIM_ARCHIVES_BUCKET,
      error: error?.message ?? 'missing signedUrl',
    });
    return null;
  }

  return data.signedUrl;
}
