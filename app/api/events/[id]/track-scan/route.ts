import { NextRequest, NextResponse } from 'next/server';
import { fetchEventFromSupabase } from '@/lib/events-api';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

/**
 * Record a QR scan for an event. No auth required (called when guest opens upload page).
 * Idempotent per request; callers should dedupe (e.g. sessionStorage) to avoid double-counting on refresh.
 */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!id) {
    return jsonError('Event id required', 400);
  }

  try {
    const event = await fetchEventFromSupabase(id);
    if (!event) {
      return jsonError('Event not found', 404);
    }

    const supabase = await createServerSupabaseClient();
    const { error } = await (supabase as any)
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
