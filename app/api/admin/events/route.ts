import { NextRequest, NextResponse } from 'next/server';
import { fetchAllEventsForAdmin } from '@/lib/events-api';
import { requireRole } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';

/**
 * Admin-only endpoint: lists all events (including drafts) with full aggregates and financials.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(['admin']);
    if ('response' in auth) {
      return auth.response;
    }

    const searchParams = request.nextUrl.searchParams;
    const limitParam = searchParams.get('limit');
    const offsetParam = searchParams.get('offset');
    const limit = limitParam !== null ? Number(limitParam) : undefined;
    const offset = offsetParam !== null ? Number(offsetParam) : undefined;

    const events = await fetchAllEventsForAdmin(auth.ctx.supabase, { limit, offset });
    return NextResponse.json(events);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Admin events fetch failed', { route: 'GET /api/admin/events', error });
    }
    return jsonError('Failed to fetch events', 500);
  }
}
