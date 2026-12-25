import { NextRequest, NextResponse } from 'next/server';
import { fetchEventFromSupabase } from '@/lib/events-api';
import { requireRole } from '@/lib/api-auth';
import { isValidUuid } from '@/lib/upload-validation';
import { jsonError } from '@/lib/api-response';

/**
 * Admin-only endpoint: returns full event details and aggregates (including drafts and budget).
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('Invalid event id', 400);
  }

  try {
    const auth = await requireRole(['admin']);
    if ('response' in auth) {
      return auth.response;
    }

    const event = await fetchEventFromSupabase(id, auth.ctx.supabase);
    if (!event) {
      return jsonError('Event not found', 404);
    }

    return NextResponse.json(event);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('GET /api/admin/events/[id] error:', error);
    }
    return jsonError('Failed to fetch event', 500);
  }
}
