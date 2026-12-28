import { NextRequest, NextResponse } from 'next/server';
import { enforceRateLimit } from '@/lib/rate-limit';
import { jsonError } from '@/lib/api-response';
import { isValidUuid, validateMediaFileBytes } from '@/lib/upload-validation';
import { fetchPublicEventById } from '@/lib/events-api';
import { searchEventFaces } from '@/lib/face-matching';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';

const MAX_SELFIE_BYTES = 10 * 1024 * 1024;

/**
 * Searches an event's indexed media for a guest's selfie and creates a pending claim
 * when matches are found.
 */
export async function POST(request: NextRequest) {
  const rateLimited = await enforceRateLimit(request, {
    bucket: 'find-photos-search',
    limit: 15,
    windowMs: 60_000,
  });
  if (rateLimited) {
    return rateLimited;
  }

  try {
    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return jsonError('Expected multipart form data', 400);
    }

    const eventId = String(formData.get('eventId') ?? '').trim();
    if (!isValidUuid(eventId)) {
      return jsonError('Valid eventId is required', 400);
    }

    const selfie = formData.get('selfie');
    if (!(selfie instanceof File)) {
      return jsonError('Selfie image file is required', 400);
    }

    if (selfie.size === 0 || selfie.size > MAX_SELFIE_BYTES) {
      return jsonError('Selfie image must be between 1 byte and 10 MB', 400);
    }

    const selfieBytes = new Uint8Array(await selfie.arrayBuffer());
    const validated = validateMediaFileBytes(selfieBytes, selfie.type);
    if (!validated.ok || validated.mediaType !== 'image') {
      return jsonError('Selfie must be a valid JPEG, PNG, GIF, or WebP image', 400);
    }

    const event = await fetchPublicEventById(eventId);
    if (!event) {
      return jsonError('Event not found', 404);
    }

    const outcome = await searchEventFaces({
      eventId: event.id,
      selfieBytes,
      mimeType: validated.mimeType,
    });

    if (outcome.status === 'provider_unconfigured') {
      return NextResponse.json({
        status: 'provider_unconfigured',
        claimId: null,
        matches: [],
        photoCount: 0,
        videoCount: 0,
        message:
          'AI face indexing is not yet active for this event. Check back soon or contact your event organizer.',
      });
    }

    if (outcome.status === 'no_face_detected') {
      return NextResponse.json({
        status: 'no_face_detected',
        claimId: null,
        matches: [],
        photoCount: 0,
        videoCount: 0,
        message:
          'We could not detect a clear face in your selfie. Please upload a well-lit, front-facing photo.',
      });
    }

    const matches = outcome.matches;
    if (matches.length === 0) {
      return NextResponse.json({
        status: 'no_matches',
        claimId: null,
        matches: [],
        photoCount: 0,
        videoCount: 0,
        message: 'No photos matching your selfie were found in this event yet.',
      });
    }

    const videoCount = matches.filter((m) => m.isVideo).length;
    const photoCount = matches.length - videoCount;

    const serviceClient = createServiceRoleClient();
    const { data: claimRow, error: claimError } = await serviceClient
      .from('claims')
      .insert({
        event_id: event.id,
        user_email: '',
        selfie_url: '',
        matched_media_ids: matches.map((m) => m.id),
        payment_status: 'pending',
      })
      .select('id')
      .single();

    if (claimError || !claimRow) {
      logger.error('Failed to create pending claim after face search', {
        route: 'POST /api/find-photos/search',
        eventId: event.id,
        error: claimError?.message ?? 'missing claim row',
      });
      return jsonError('Failed to prepare photo claim', 500);
    }

    return NextResponse.json({
      status: 'ok',
      claimId: claimRow.id,
      matches,
      photoCount,
      videoCount,
    });
  } catch (error) {
    logger.error('Unexpected error during photo search', {
      route: 'POST /api/find-photos/search',
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonError('Search failed. Please try again.', 500);
  }
}
