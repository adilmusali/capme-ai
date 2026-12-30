import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { fetchPublicEventById } from '@/lib/events-api';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { enforceRateLimit } from '@/lib/rate-limit';
import { isValidUuid } from '@/lib/upload-validation';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';
import type { QrScanSource } from '@/lib/types';

const trackScanBodySchema = z.object({
  source: z.enum(['upload', 'find_photos']).optional(),
});

/**
 * Records a QR code scan for a public event (rate-limited per IP and event).
 * Supports optional JSON body `{ source: 'upload' | 'find_photos' }`, defaulting to 'upload'.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('Invalid event id', 400);
  }

  let source: QrScanSource = 'upload';
  try {
    const rawBody = await request.text();
    if (rawBody.trim().length > 0) {
      const parsedJson: unknown = JSON.parse(rawBody);
      const parsed = trackScanBodySchema.safeParse(parsedJson);
      if (!parsed.success) {
        return jsonError('Invalid scan source', 400);
      }
      source = parsed.data.source ?? 'upload';
    }
  } catch {
    return jsonError('Invalid JSON payload', 400);
  }

  const rateLimited = await enforceRateLimit(request, {
    bucket: 'track-scan',
    limit: 20,
    windowMs: 60_000,
    keySuffix: id,
  });
  if (rateLimited) {
    return rateLimited;
  }

  try {
    const event = await fetchPublicEventById(id);
    if (!event) {
      return jsonError('Event not found', 404);
    }

    const supabase = await createServerSupabaseClient();
    let { error } = await supabase
      .from('qr_scan_events')
      .insert({ event_id: id, source });

    // Gracefully fall back if the source column migration has not been applied yet.
    if (error && error.code === '42703') {
      logger.warn('qr_scan_events.source column missing; falling back to insert without source', {
        route: 'POST /api/events/[id]/track-scan',
        eventId: id,
      });
      const fallback = await supabase
        .from('qr_scan_events')
        .insert({ event_id: id });
      error = fallback.error;
    }

    if (error) {
      logger.error('Failed to record QR scan event', {
        route: 'POST /api/events/[id]/track-scan',
        eventId: id,
        source,
        error: error.message,
      });
      return jsonError('Failed to record scan', 500);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    logger.error('Unexpected error recording QR scan event', {
      route: 'POST /api/events/[id]/track-scan',
      eventId: id,
      source,
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonError('Failed to record scan', 500);
  }
}
