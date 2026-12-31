import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { enforceRateLimit } from '@/lib/rate-limit';
import { jsonError } from '@/lib/api-response';
import {
  buildAndStoreClaimArchive,
  buildClaimDownloadFilename,
  computeDownloadExpiryIso,
  verifyClaimDownloadToken,
} from '@/lib/claim-fulfillment';
import { claimPaidEvent, inngest } from '@/lib/inngest/client';
import { logger } from '@/lib/logger';
import { CLAIM_ARCHIVE_SIGNED_URL_TTL_SECONDS } from '@/lib/storage-buckets';
import { signClaimArchiveDownloadUrl } from '@/lib/storage-urls';
import { getStripe } from '@/lib/stripe';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { isValidUuid } from '@/lib/upload-validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STRIPE_CHECKOUT_SESSION_ID_REGEX = /^cs_(test|live)_[A-Za-z0-9]+$/;
const MAX_SYNC_BUILD_BYTES = 50 * 1024 * 1024;
const MAX_SYNC_BUILD_FILES = 25;

/**
 * Verifies entitlement for a paid claim (via portable HMAC ?token= or post-checkout ?session_id=),
 * blocks refunded/revoked/expired claims, and serves the high-resolution ZIP archive from private
 * storage via a short-lived signed download URL.
 */
export async function GET(
  request: NextRequest,
  context: { params: { id: string } }
) {
  const rateLimited = await enforceRateLimit(request, {
    bucket: 'claims-download',
    limit: 10,
    windowMs: 60_000,
  });
  if (rateLimited) {
    return rateLimited;
  }

  const claimId = context.params?.id?.trim();
  const token = request.nextUrl.searchParams.get('token')?.trim() ?? '';
  const sessionId = request.nextUrl.searchParams.get('session_id')?.trim() ?? '';
  const isJsonFormat = request.nextUrl.searchParams.get('format') === 'json';

  if (!isValidUuid(claimId)) {
    return jsonError('Invalid claim ID', 400);
  }
  if (!token && !sessionId) {
    return jsonError('A valid download token or session_id is required', 400);
  }
  if (!token && !STRIPE_CHECKOUT_SESSION_ID_REGEX.test(sessionId)) {
    return jsonError('Valid session_id is required', 400);
  }

  try {
    const serviceClient = createServiceRoleClient();
    const { data: claim, error: claimError } = await serviceClient
      .from('claims')
      .select(
        'id, event_id, matched_media_ids, payment_status, user_email, download_token_nonce, download_expires_at, archive_path, archive_size_bytes, archive_status, download_count'
      )
      .eq('id', claimId)
      .maybeSingle();

    if (claimError || !claim) {
      return jsonError('Claim not found', 404);
    }

    // Hard-block refunded or rejected claims regardless of Stripe session payment_status.
    if (claim.payment_status === 'refunded' || claim.payment_status === 'rejected') {
      return jsonError('Download access has been revoked for this claim', 403);
    }

    let downloadExpiresAt = claim.download_expires_at;

    if (token) {
      if (claim.payment_status !== 'paid') {
        return jsonError('Payment has not been completed for this claim', 402);
      }
      if (!verifyClaimDownloadToken(claim.id, claim.download_token_nonce, token)) {
        return jsonError('Invalid or revoked download link', 403);
      }
      if (downloadExpiresAt && new Date(downloadExpiresAt).getTime() <= Date.now()) {
        return jsonError('This download link has expired', 410);
      }
    } else {
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (session.payment_status !== 'paid') {
        return jsonError('Payment has not been completed for this session', 402);
      }

      const sessionClaimId = session.metadata?.claimId?.trim();
      if (sessionClaimId !== claimId) {
        return jsonError('Checkout session does not match this claim', 403);
      }

      // Check payments table to ensure this checkout session has not been refunded.
      const { data: paymentRow } = await serviceClient
        .from('payments')
        .select('status')
        .eq('stripe_id', session.id)
        .maybeSingle();
      if (paymentRow?.status === 'refunded') {
        return jsonError('Download access has been revoked for this refunded payment', 403);
      }

      // Promote pending/approved claim if the post-checkout redirect arrived ahead of the webhook.
      if (claim.payment_status !== 'paid') {
        const nonce = claim.download_token_nonce ?? crypto.randomUUID();
        downloadExpiresAt = downloadExpiresAt ?? computeDownloadExpiryIso();
        const sessionEmail =
          session.customer_email ??
          session.customer_details?.email ??
          session.metadata?.userEmail ??
          claim.user_email ??
          null;

        await serviceClient
          .from('claims')
          .update({
            payment_status: 'paid',
            stripe_checkout_session_id: session.id,
            download_token_nonce: nonce,
            download_expires_at: downloadExpiresAt,
            download_url: `/download/${claim.id}`,
            ...(sessionEmail ? { user_email: sessionEmail } : {}),
          })
          .eq('id', claim.id);

        try {
          await inngest.send(
            claimPaidEvent.create({
              claimId: claim.id,
              eventId: claim.event_id,
            })
          );
        } catch {
          // Non-fatal: on-demand build below still fulfills the download immediately.
        }
      }
    }

    const mediaIds = Array.isArray(claim.matched_media_ids)
      ? claim.matched_media_ids.filter((id): id is string => typeof id === 'string' && isValidUuid(id))
      : [];

    if (mediaIds.length === 0) {
      return jsonError('No downloadable media files are linked to this claim', 404);
    }

    const { data: eventRow } = await serviceClient
      .from('events')
      .select('name')
      .eq('id', claim.event_id)
      .maybeSingle();
    const eventName = eventRow?.name ?? 'Capme Event';

    let archivePath = claim.archive_status === 'ready' ? claim.archive_path : null;
    let archiveSizeBytes = claim.archive_size_bytes ?? null;

    if (!archivePath) {
      const { data: uploadMeta } = await serviceClient
        .from('uploads')
        .select('id, file_size_bytes')
        .eq('event_id', claim.event_id)
        .in('id', mediaIds);

      const totalBytes = (uploadMeta ?? []).reduce(
        (sum, row) => sum + (typeof row.file_size_bytes === 'number' ? row.file_size_bytes : 0),
        0
      );

      const canBuildSynchronously =
        mediaIds.length <= MAX_SYNC_BUILD_FILES && totalBytes <= MAX_SYNC_BUILD_BYTES;

      if (!canBuildSynchronously) {
        try {
          await inngest.send(
            claimPaidEvent.create({
              claimId: claim.id,
              eventId: claim.event_id,
            })
          );
        } catch {
          // Ignore enqueue error; caller can retry polling.
        }

        if (isJsonFormat) {
          return NextResponse.json(
            {
              status: 'building',
              eventName,
              fileCount: mediaIds.length,
              downloadExpiresAt,
            },
            { status: 202, headers: { 'Cache-Control': 'no-store' } }
          );
        }

        const qs = token
          ? `token=${encodeURIComponent(token)}`
          : `session_id=${encodeURIComponent(sessionId)}`;
        return NextResponse.redirect(
          new URL(`/download/${encodeURIComponent(claim.id)}?${qs}`, request.url),
          { status: 302, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const built = await buildAndStoreClaimArchive(claim.id, serviceClient);
      archivePath = built.archivePath;
      archiveSizeBytes = built.archiveSizeBytes;
    }

    const filename = buildClaimDownloadFilename(eventName, claim.id);
    const signedUrl = await signClaimArchiveDownloadUrl(
      archivePath,
      filename,
      CLAIM_ARCHIVE_SIGNED_URL_TTL_SECONDS,
      serviceClient
    );

    if (!signedUrl) {
      return jsonError('Failed to generate download link for archive', 502);
    }

    if (isJsonFormat) {
      return NextResponse.json(
        {
          status: 'ready',
          downloadUrl: signedUrl,
          expiresInSeconds: CLAIM_ARCHIVE_SIGNED_URL_TTL_SECONDS,
          eventName,
          fileCount: mediaIds.length,
          archiveSizeBytes,
          downloadExpiresAt,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    await serviceClient
      .from('claims')
      .update({
        download_count: (claim.download_count ?? 0) + 1,
        last_downloaded_at: new Date().toISOString(),
      })
      .eq('id', claim.id);

    return NextResponse.redirect(signedUrl, {
      status: 302,
      headers: {
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    logger.error('Failed to fulfill claim ZIP download', {
      route: 'GET /api/claims/[id]/download',
      claimId,
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonError('Failed to prepare download archive', 500);
  }
}
