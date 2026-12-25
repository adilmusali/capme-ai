import { NextRequest, NextResponse } from 'next/server';
import { fetchPublicEventById } from '@/lib/events-api';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { enforceRateLimit } from '@/lib/rate-limit';
import { isValidUuid } from '@/lib/upload-validation';
import { jsonError } from '@/lib/api-response';

/**
 * Records a QR code scan for a public event (rate-limited per IP and event).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('Invalid event id', 400);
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
    const { error } = await supabase
      .from('qr_scan_events')
      .insert({ event_id: id });

    if (error) {
      if (process.env.NODE_ENV === 'development') {
        console.error('POST /api/events/[id]/track-scan insert error:', error);
      }
      return jsonError('Failed to record scan', 500);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.error('POST /api/events/[id]/track-scan error:', err);
    }
    return jsonError('Failed to record scan', 500);
  }
}
