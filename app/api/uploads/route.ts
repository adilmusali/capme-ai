import { NextRequest, NextResponse } from 'next/server';
import {
  fetchUploadsByEventId,
  fetchUploadsForEventIds,
} from '@/lib/uploads-api';
import { requireRole } from '@/lib/api-auth';
import { logger } from '@/lib/logger';
import { isValidUuid } from '@/lib/upload-validation';
import { jsonError } from '@/lib/api-response';

/**
 * Lists uploads for one or more events (?eventId=... or ?eventIds=id1,id2).
 * Restricted to active organizers (own events via RLS) and active admins.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(['organizer', 'admin']);
    if ('response' in auth) {
      return auth.response;
    }

    const searchParams = request.nextUrl.searchParams;
    const eventId = searchParams.get('eventId');
    const eventIdsParam = searchParams.get('eventIds');
    const limitParam = searchParams.get('limit');
    const limit = limitParam !== null ? Number(limitParam) : undefined;

    if (eventId) {
      if (!isValidUuid(eventId)) {
        return jsonError('Invalid eventId', 400);
      }
      const uploads = await fetchUploadsByEventId(eventId, auth.ctx.supabase, limit);
      return NextResponse.json(uploads);
    }

    if (eventIdsParam) {
      const eventIds = eventIdsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (eventIds.length === 0 || eventIds.length > 100) {
        return jsonError('eventIds must contain between 1 and 100 valid event IDs', 400);
      }
      if (!eventIds.every((id) => isValidUuid(id))) {
        return jsonError('eventIds contains an invalid UUID', 400);
      }
      const uploads = await fetchUploadsForEventIds(eventIds, auth.ctx.supabase, limit);
      return NextResponse.json(uploads);
    }

    return jsonError('Provide query param eventId or eventIds', 400);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Uploads fetch failed', { route: 'GET /api/uploads', error });
    }
    return jsonError('Failed to fetch uploads', 500);
  }
}
