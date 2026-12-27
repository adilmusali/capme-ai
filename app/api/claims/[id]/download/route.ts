import { NextRequest, NextResponse } from 'next/server';
import { enforceRateLimit } from '@/lib/rate-limit';
import { jsonError } from '@/lib/api-response';
import { isValidUuid } from '@/lib/upload-validation';
import { getStripe } from '@/lib/stripe';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { createZipArchive, type ZipEntry } from '@/lib/zip';
import { logger } from '@/lib/logger';

const STRIPE_CHECKOUT_SESSION_ID_REGEX = /^cs_(test|live)_[A-Za-z0-9]+$/;

function filenameFromUrl(fileUrl: string, fallbackIndex: number): string {
  try {
    const pathname = new URL(fileUrl).pathname;
    const last = pathname.split('/').pop();
    return last && last.length > 0 ? decodeURIComponent(last) : `photo-${fallbackIndex + 1}`;
  } catch {
    return `photo-${fallbackIndex + 1}`;
  }
}

/**
 * Verifies a paid Stripe Checkout session for a claim and streams the matched media
 * files as a downloadable ZIP archive.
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
  const sessionId = request.nextUrl.searchParams.get('session_id')?.trim();

  if (!isValidUuid(claimId)) {
    return jsonError('Invalid claim ID', 400);
  }
  if (!sessionId || !STRIPE_CHECKOUT_SESSION_ID_REGEX.test(sessionId)) {
    return jsonError('Valid session_id is required', 400);
  }

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== 'paid') {
      return jsonError('Payment has not been completed for this session', 402);
    }

    const sessionClaimId = session.metadata?.claimId?.trim();
    if (sessionClaimId !== claimId) {
      return jsonError('Checkout session does not match this claim', 403);
    }

    const serviceClient = createServiceRoleClient();
    const { data: claim, error: claimError } = await serviceClient
      .from('claims')
      .select('id, event_id, matched_media_ids, payment_status')
      .eq('id', claimId)
      .maybeSingle();

    if (claimError || !claim) {
      return jsonError('Claim not found', 404);
    }

    // Ensure claim reflects paid state if the redirect arrived ahead of the webhook.
    if (claim.payment_status !== 'paid') {
      await serviceClient
        .from('claims')
        .update({ payment_status: 'paid' })
        .eq('id', claim.id);
    }

    const mediaIds = Array.isArray(claim.matched_media_ids)
      ? claim.matched_media_ids.filter((id): id is string => typeof id === 'string' && isValidUuid(id))
      : [];

    if (mediaIds.length === 0) {
      return jsonError('No downloadable media files are linked to this claim', 404);
    }

    const { data: uploads, error: uploadsError } = await serviceClient
      .from('uploads')
      .select('id, file_url')
      .eq('event_id', claim.event_id)
      .in('id', mediaIds);

    if (uploadsError || !uploads || uploads.length === 0) {
      return jsonError('Matched media files could not be found', 404);
    }

    const entries: ZipEntry[] = [];
    for (let i = 0; i < uploads.length; i++) {
      const upload = uploads[i];
      if (!upload.file_url) continue;
      try {
        const res = await fetch(upload.file_url);
        if (!res.ok) continue;
        const data = new Uint8Array(await res.arrayBuffer());
        entries.push({
          name: filenameFromUrl(upload.file_url, i),
          data,
        });
      } catch {
        // Skip unreachable individual files rather than failing the entire archive.
      }
    }

    if (entries.length === 0) {
      return jsonError('Could not retrieve media files for download', 502);
    }

    const zipBytes = createZipArchive(entries);
    const shortId = claim.id.slice(0, 8);

    return new NextResponse(Buffer.from(zipBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="capme-photos-${shortId}.zip"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    logger.error('Failed to build claim ZIP download', {
      route: 'GET /api/claims/[id]/download',
      claimId,
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonError('Failed to prepare download archive', 500);
  }
}
