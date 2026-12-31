import crypto from 'crypto';
import { NonRetriableError } from 'inngest';
import {
  buildAndStoreClaimArchive,
  computeDownloadExpiryIso,
  createClaimDownloadToken,
  invalidateClaimArchive,
} from '@/lib/claim-fulfillment';
import { sendClaimDownloadEmail } from '@/lib/email';
import { claimPaidEvent, inngest, type ClaimPaidEventData } from '@/lib/inngest/client';
import { logger } from '@/lib/logger';
import { formatCents, TOTAL_CHECKOUT_CENTS } from '@/lib/pricing';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { isValidUuid } from '@/lib/upload-validation';

const MAX_EXPIRED_ARCHIVE_CLEANUP_BATCH = 100;

interface FulfillmentStepRunner {
  run: <T>(id: string, fn: () => Promise<T> | T) => Promise<T>;
}

type LoadedPaidClaim =
  | { action: 'skip'; reason: 'claim_not_found' | 'not_paid' }
  | {
      action: 'fulfill';
      claimId: string;
      eventId: string;
      eventName: string;
      userEmail: string;
      matchCount: number;
      archiveReady: boolean;
      downloadTokenNonce: string;
      downloadExpiresAt: string;
      emailAlreadySent: boolean;
    };

function resolveAppBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && (configured.startsWith('http://') || configured.startsWith('https://'))) {
    return configured.replace(/\/$/, '');
  }
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}`;
  }
  return 'http://localhost:3000';
}

/**
 * Durable fulfillment worker for paid claims: pre-builds the high-resolution ZIP archive
 * in claim-archives and sends the buyer's receipt + portable download link email once.
 */
export async function handleFulfillPaidClaim({
  event,
  step,
}: {
  event: { data: ClaimPaidEventData };
  step: FulfillmentStepRunner;
}): Promise<{ status: string; emailSent?: boolean; reason?: string }> {
  const { claimId, eventId } = event.data;
  if (!isValidUuid(claimId) || !isValidUuid(eventId)) {
    throw new NonRetriableError('Invalid claimId or eventId for claim fulfillment');
  }

  const loaded = await step.run<LoadedPaidClaim>('load-paid-claim', async () => {
    const serviceClient = createServiceRoleClient();
    const { data: claim, error: claimError } = await serviceClient
      .from('claims')
      .select(
        'id, event_id, user_email, matched_media_ids, payment_status, download_token_nonce, download_expires_at, archive_path, archive_status, fulfillment_email_sent_at'
      )
      .eq('id', claimId)
      .eq('event_id', eventId)
      .maybeSingle();

    if (claimError) {
      throw new Error(`Failed to load claim for fulfillment: ${claimError.message}`);
    }
    if (!claim) {
      return { action: 'skip', reason: 'claim_not_found' };
    }
    if (claim.payment_status !== 'paid') {
      return { action: 'skip', reason: 'not_paid' };
    }

    let nonce = claim.download_token_nonce;
    let expiresAt = claim.download_expires_at;
    if (!nonce || !expiresAt) {
      nonce = nonce ?? crypto.randomUUID();
      expiresAt = expiresAt ?? computeDownloadExpiryIso();
      const { error: patchError } = await serviceClient
        .from('claims')
        .update({
          download_token_nonce: nonce,
          download_expires_at: expiresAt,
        })
        .eq('id', claim.id);
      if (patchError) {
        throw new Error(`Failed to initialize claim download token nonce: ${patchError.message}`);
      }
    }

    const { data: eventRow } = await serviceClient
      .from('events')
      .select('name')
      .eq('id', claim.event_id)
      .maybeSingle();

    const matchCount = Array.isArray(claim.matched_media_ids)
      ? claim.matched_media_ids.length
      : 0;

    return {
      action: 'fulfill',
      claimId: claim.id,
      eventId: claim.event_id,
      eventName: eventRow?.name ?? 'Capme Event',
      userEmail: (claim.user_email ?? '').trim(),
      matchCount,
      archiveReady: claim.archive_status === 'ready' && Boolean(claim.archive_path),
      downloadTokenNonce: nonce,
      downloadExpiresAt: expiresAt,
      emailAlreadySent: Boolean(claim.fulfillment_email_sent_at),
    };
  });

  if (loaded.action === 'skip') {
    return { status: 'skipped', reason: loaded.reason };
  }

  if (!loaded.archiveReady) {
    await step.run('build-claim-archive', async () => {
      const serviceClient = createServiceRoleClient();
      return buildAndStoreClaimArchive(loaded.claimId, serviceClient);
    });
  }

  const emailResult = await step.run('send-fulfillment-email', async () => {
    if (loaded.emailAlreadySent || !loaded.userEmail) {
      return { sent: false };
    }

    const token = createClaimDownloadToken(loaded.claimId, loaded.downloadTokenNonce);
    const downloadUrl = `${resolveAppBaseUrl()}/download/${encodeURIComponent(loaded.claimId)}?token=${encodeURIComponent(token)}`;

    const delivery = await sendClaimDownloadEmail({
      claimId: loaded.claimId,
      to: loaded.userEmail,
      eventName: loaded.eventName,
      matchCount: loaded.matchCount,
      downloadUrl,
      expiresAt: loaded.downloadExpiresAt,
      amountFormatted: formatCents(TOTAL_CHECKOUT_CENTS),
    });

    if (delivery.sent) {
      const serviceClient = createServiceRoleClient();
      await serviceClient
        .from('claims')
        .update({ fulfillment_email_sent_at: new Date().toISOString() })
        .eq('id', loaded.claimId);
    }

    return { sent: delivery.sent };
  });

  return { status: 'fulfilled', emailSent: emailResult.sent };
}

/**
 * Scheduled daily cleanup that removes expired cached ZIP archives from claim-archives.
 */
export async function handleCleanupExpiredClaimArchives({
  step,
}: {
  step: FulfillmentStepRunner;
}): Promise<{ cleaned: number }> {
  const cleaned = await step.run('purge-expired-claim-archives', async () => {
    const serviceClient = createServiceRoleClient();
    const nowIso = new Date().toISOString();

    const { data: expiredClaims, error } = await serviceClient
      .from('claims')
      .select('id, archive_path')
      .not('archive_path', 'is', null)
      .lt('download_expires_at', nowIso)
      .limit(MAX_EXPIRED_ARCHIVE_CLEANUP_BATCH);

    if (error) {
      throw new Error(`Failed to query expired claim archives: ${error.message}`);
    }

    const rows = expiredClaims ?? [];
    for (const row of rows) {
      await invalidateClaimArchive(row.id, row.archive_path, serviceClient);
    }

    if (rows.length > 0) {
      logger.info('Purged expired cached claim archives', { count: rows.length });
    }

    return rows.length;
  });

  return { cleaned };
}

export const fulfillPaidClaimFn = inngest.createFunction(
  {
    id: 'fulfill-paid-claim',
    name: 'Fulfill Paid Claim Archive & Email',
    triggers: [claimPaidEvent],
    idempotency: 'event.data.claimId',
    concurrency: { limit: 3 },
    retries: 3,
  },
  handleFulfillPaidClaim
);

export const cleanupExpiredClaimArchivesFn = inngest.createFunction(
  {
    id: 'cleanup-expired-claim-archives',
    name: 'Cleanup Expired Claim Archives',
    triggers: [{ cron: '0 3 * * *' }],
    retries: 2,
  },
  handleCleanupExpiredClaimArchives
);
