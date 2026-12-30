import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';
import { fetchOrganizerAnalytics } from '@/lib/organizer-analytics-api';
import { isValidUuid } from '@/lib/upload-validation';

export const dynamic = 'force-dynamic';

const analyticsQuerySchema = z.object({
  range: z.enum(['7d', '30d', '90d', '1y', 'all']).default('30d'),
  eventId: z.string().trim().min(1).optional(),
});

/**
 * Returns RLS-scoped analytics, conversion funnel metrics, activity time series,
 * and per-event performance rows for the logged-in active organizer.
 */
export async function GET(request: NextRequest) {
  let userId: string | undefined;
  let rangeParam: string | undefined;
  let eventIdParam: string | undefined;

  try {
    const auth = await requireRole(['organizer']);
    if ('response' in auth) {
      return auth.response;
    }
    userId = auth.ctx.user.id;

    const searchParams = request.nextUrl.searchParams;
    const rawRange = searchParams.get('range');
    const rawEventId = searchParams.get('eventId');

    const parsed = analyticsQuerySchema.safeParse({
      range: rawRange && rawRange.trim().length > 0 ? rawRange.trim() : undefined,
      eventId: rawEventId && rawEventId.trim().length > 0 ? rawEventId.trim() : undefined,
    });

    if (!parsed.success) {
      return jsonError('Invalid analytics query parameters', 400);
    }

    rangeParam = parsed.data.range;
    eventIdParam = parsed.data.eventId;

    if (eventIdParam && !isValidUuid(eventIdParam)) {
      return jsonError('Invalid eventId', 400);
    }

    const result = await fetchOrganizerAnalytics(
      auth.ctx.user.id,
      {
        range: parsed.data.range,
        eventId: eventIdParam ?? null,
      },
      auth.ctx.supabase
    );

    if (!result.foundEvent) {
      return jsonError('Event not found', 404);
    }

    return NextResponse.json(result.data, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    logger.error('Organizer analytics fetch failed', {
      route: 'GET /api/organizer/analytics',
      userId,
      range: rangeParam,
      eventId: eventIdParam,
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonError('Failed to fetch analytics', 500);
  }
}
