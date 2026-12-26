import { NextRequest, NextResponse } from 'next/server';
import { fetchClaimsForOrganizer } from '@/lib/claims-api';
import { requireRole } from '@/lib/api-auth';
import { isValidUuid } from '@/lib/upload-validation';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';

/**
 * Lists claims for the logged-in active organizer's events.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(['organizer']);
    if ('response' in auth) {
      return auth.response;
    }

    const searchParams = request.nextUrl.searchParams;
    const eventId = searchParams.get('eventId') || null;
    const status = searchParams.get('status') || null;
    const limitParam = searchParams.get('limit');
    const limit = limitParam !== null ? Number(limitParam) : undefined;

    if (eventId && !isValidUuid(eventId)) {
      return jsonError('Invalid eventId', 400);
    }

    const claims = await fetchClaimsForOrganizer(
      auth.ctx.user.id,
      { eventId, status, limit },
      auth.ctx.supabase
    );
    return NextResponse.json(claims);
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Organizer claims fetch failed', { route: 'GET /api/organizer/claims', error: err });
    }
    return jsonError('Failed to fetch claims', 500);
  }
}
