import { NextRequest, NextResponse } from 'next/server';
import {
  fetchUploadsByEventId,
  fetchUploadsForEventIds,
} from '@/lib/uploads-api';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

/**
 * GET /api/uploads?eventId=... or ?eventIds=id1,id2,id3
 * List uploads for one or more events. Requires authenticated user.
 * RLS: organizers see only their events' uploads; admins see all.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const searchParams = request.nextUrl.searchParams;
    const eventId = searchParams.get('eventId');
    const eventIdsParam = searchParams.get('eventIds');

    if (eventId) {
      const uploads = await fetchUploadsByEventId(eventId, supabase);
      return NextResponse.json(uploads);
    }

    if (eventIdsParam) {
      const eventIds = eventIdsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (eventIds.length === 0) {
        return jsonError('eventIds must be a non-empty comma-separated list', 400);
      }
      const uploads = await fetchUploadsForEventIds(eventIds, supabase);
      return NextResponse.json(uploads);
    }

    return jsonError('Provide query param eventId or eventIds', 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch uploads';
    if (process.env.NODE_ENV === 'development') {
      console.error('GET /api/uploads error:', error);
      return jsonError(message, 500);
    }
    return jsonError('Failed to fetch uploads', 500);
  }
}
