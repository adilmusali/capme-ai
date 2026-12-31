import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getDownloadLinkTtlDays, getDownloadTokenSecret } from '@/lib/env';
import { logger } from '@/lib/logger';
import { CLAIM_ARCHIVES_BUCKET, EVENT_UPLOADS_BUCKET } from '@/lib/storage-buckets';
import { resolveUploadStoragePath } from '@/lib/storage-urls';
import type { Database } from '@/lib/supabase';
import { isValidUuid } from '@/lib/upload-validation';
import { buildFriendlyEntryName, ZipArchiveBuilder } from '@/lib/zip';

const ARCHIVE_DOWNLOAD_CONCURRENCY = 3;
const MAX_ARCHIVE_FILES = 500;

export interface ClaimArchiveBuildResult {
  archivePath: string;
  archiveSizeBytes: number;
  fileCount: number;
}

/**
 * Builds the canonical object key inside the private claim-archives bucket for a claim.
 */
export function buildClaimArchiveStoragePath(claimId: string): string {
  const cleanClaimId = claimId?.trim();
  if (!isValidUuid(cleanClaimId)) {
    throw new Error('Invalid claim ID for archive storage path');
  }
  return `${cleanClaimId.toLowerCase()}/archive.zip`;
}

/**
 * Builds a clean user-facing ZIP download filename for Content-Disposition.
 */
export function buildClaimDownloadFilename(eventName: string, claimId: string): string {
  const slug = eventName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const shortId = claimId.slice(0, 8).toLowerCase();
  return slug ? `capme-${slug}-${shortId}.zip` : `capme-photos-${shortId}.zip`;
}

/**
 * Computes the UTC ISO expiration timestamp for a newly paid claim download link.
 */
export function computeDownloadExpiryIso(
  fromDate: Date = new Date(),
  env: NodeJS.ProcessEnv = process.env
): string {
  const ttlDays = getDownloadLinkTtlDays(env);
  const expiresAt = new Date(fromDate.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  return expiresAt.toISOString();
}

/**
 * Derives a portable HMAC-SHA256 download token from the server secret, claim ID, and per-claim nonce.
 */
export function createClaimDownloadToken(
  claimId: string,
  nonce: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  const cleanClaimId = claimId?.trim().toLowerCase();
  const cleanNonce = nonce?.trim().toLowerCase();
  if (!isValidUuid(cleanClaimId) || !isValidUuid(cleanNonce)) {
    throw new Error('Valid claimId and nonce UUIDs are required to create a download token');
  }

  const secret = getDownloadTokenSecret(env);
  return crypto
    .createHmac('sha256', secret)
    .update(`${cleanClaimId}:${cleanNonce}`)
    .digest('base64url');
}

/**
 * Verifies a portable download token in constant time against the claim's stored nonce.
 */
export function verifyClaimDownloadToken(
  claimId: string,
  nonce: string | null | undefined,
  providedToken: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (!nonce || !providedToken || !isValidUuid(claimId) || !isValidUuid(nonce)) {
    return false;
  }

  const expected = createClaimDownloadToken(claimId, nonce, env);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(providedToken.trim(), 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function extensionFromPathOrType(storagePath: string, fileType: string | null | undefined): string {
  const basename = storagePath.split('/').pop() ?? '';
  const dotIdx = basename.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < basename.length - 1) {
    const ext = basename.slice(dotIdx + 1).replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    if (ext) return ext;
  }
  const normalized = (fileType ?? '').toLowerCase();
  if (normalized.includes('video')) return 'mp4';
  return 'jpg';
}

/**
 * Downloads all matched original files for a paid claim from the private event-uploads bucket,
 * packages them into a ZIP archive, uploads it to claim-archives, and marks the claim ready.
 */
export async function buildAndStoreClaimArchive(
  claimId: string,
  serviceClient: SupabaseClient<Database>
): Promise<ClaimArchiveBuildResult> {
  if (!isValidUuid(claimId)) {
    throw new Error('Invalid claim ID');
  }

  const { data: claim, error: claimError } = await serviceClient
    .from('claims')
    .select('id, event_id, matched_media_ids, payment_status')
    .eq('id', claimId)
    .maybeSingle();

  if (claimError || !claim) {
    throw new Error('Claim not found');
  }
  if (claim.payment_status !== 'paid') {
    throw new Error(`Claim is not eligible for archive fulfillment (${claim.payment_status})`);
  }

  const mediaIds = Array.isArray(claim.matched_media_ids)
    ? claim.matched_media_ids
        .filter((id): id is string => typeof id === 'string' && isValidUuid(id))
        .slice(0, MAX_ARCHIVE_FILES)
    : [];

  if (mediaIds.length === 0) {
    throw new Error('No matched media files are linked to this claim');
  }

  await serviceClient
    .from('claims')
    .update({ archive_status: 'building' })
    .eq('id', claim.id);

  try {
    const [{ data: eventRow }, { data: uploads, error: uploadsError }] = await Promise.all([
      serviceClient.from('events').select('name').eq('id', claim.event_id).maybeSingle(),
      serviceClient
        .from('uploads')
        .select('id, storage_path, file_url, file_type')
        .eq('event_id', claim.event_id)
        .in('id', mediaIds),
    ]);

    if (uploadsError || !uploads || uploads.length === 0) {
      throw new Error('Matched media files could not be found');
    }

    const eventName = eventRow?.name ?? 'Capme Event';
    const builder = new ZipArchiveBuilder();
    const chunks: Buffer[] = [];
    let includedCount = 0;

    for (let i = 0; i < uploads.length; i += ARCHIVE_DOWNLOAD_CONCURRENCY) {
      const batch = uploads.slice(i, i + ARCHIVE_DOWNLOAD_CONCURRENCY);
      const downloaded = await Promise.all(
        batch.map(async (upload) => {
          const storagePath = resolveUploadStoragePath(upload);
          if (!storagePath) return null;
          try {
            const { data: blob, error: downloadError } = await serviceClient.storage
              .from(EVENT_UPLOADS_BUCKET)
              .download(storagePath);
            if (downloadError || !blob) {
              logger.warn('Skipping unreadable upload during claim archive build', {
                claimId: claim.id,
                uploadId: upload.id,
                error: downloadError?.message ?? 'missing blob',
              });
              return null;
            }
            const data = new Uint8Array(await blob.arrayBuffer());
            const ext = extensionFromPathOrType(storagePath, upload.file_type);
            return { ext, data };
          } catch (err) {
            logger.warn('Exception downloading upload during claim archive build', {
              claimId: claim.id,
              uploadId: upload.id,
              error: err instanceof Error ? err.message : String(err),
            });
            return null;
          }
        })
      );

      for (const item of downloaded) {
        if (!item) continue;
        const entryName = buildFriendlyEntryName(eventName, includedCount, item.ext);
        const [localHeader, fileData] = builder.addEntry({ name: entryName, data: item.data });
        chunks.push(Buffer.from(localHeader.buffer, localHeader.byteOffset, localHeader.byteLength));
        if (fileData.byteLength > 0) {
          chunks.push(Buffer.from(fileData.buffer, fileData.byteOffset, fileData.byteLength));
        }
        includedCount += 1;
      }
    }

    if (includedCount === 0) {
      throw new Error('Could not retrieve any media files from private storage');
    }

    for (const tail of builder.finalize()) {
      chunks.push(Buffer.from(tail.buffer, tail.byteOffset, tail.byteLength));
    }

    const archiveBuffer = Buffer.concat(chunks);
    const archivePath = buildClaimArchiveStoragePath(claim.id);

    const { error: uploadError } = await serviceClient.storage
      .from(CLAIM_ARCHIVES_BUCKET)
      .upload(archivePath, archiveBuffer, {
        contentType: 'application/zip',
        upsert: true,
      });

    if (uploadError) {
      throw new Error(`Failed to store claim archive: ${uploadError.message}`);
    }

    const { error: finalizeError } = await serviceClient
      .from('claims')
      .update({
        archive_path: archivePath,
        archive_size_bytes: archiveBuffer.byteLength,
        archive_status: 'ready',
      })
      .eq('id', claim.id);

    if (finalizeError) {
      throw new Error(`Failed to update claim archive metadata: ${finalizeError.message}`);
    }

    return {
      archivePath,
      archiveSizeBytes: archiveBuffer.byteLength,
      fileCount: includedCount,
    };
  } catch (error) {
    await serviceClient
      .from('claims')
      .update({ archive_status: 'failed' })
      .eq('id', claim.id);
    throw error;
  }
}

/**
 * Removes a cached ZIP archive from claim-archives and resets archive columns on the claim.
 */
export async function invalidateClaimArchive(
  claimId: string,
  archivePath: string | null | undefined,
  serviceClient: SupabaseClient<Database>
): Promise<void> {
  if (archivePath) {
    try {
      await serviceClient.storage.from(CLAIM_ARCHIVES_BUCKET).remove([archivePath]);
    } catch (err) {
      logger.warn('Failed to remove cached claim archive object', {
        claimId,
        archivePath,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  await serviceClient
    .from('claims')
    .update({
      archive_path: null,
      archive_size_bytes: null,
      archive_status: 'none',
    })
    .eq('id', claimId);
}
