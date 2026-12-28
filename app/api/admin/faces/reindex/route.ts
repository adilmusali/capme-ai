import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { facesReindexRequestedEvent, inngest } from '@/lib/inngest/client';
import { logger } from '@/lib/logger';
import { enforceRateLimit } from '@/lib/rate-limit';

const reindexBodySchema = z.object({
  eventId: z.string().uuid('Invalid eventId').optional(),
  includeFailed: z.boolean().optional().default(true),
});

/**
 * Admin-only endpoint that counts eligible pending/failed image uploads and
 * dispatches a background Inngest re-indexing job.
 */
export async function POST(request: NextRequest) {
  const rateLimited = await enforceRateLimit(request, {
    bucket: 'admin-faces-reindex',
    limit: 10,
    windowMs: 60_000,
  });
  if (rateLimited) {
    return rateLimited;
  }

  const auth = await requireRole(['admin']);
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => ({}));
  const bodyCandidate =
    rawBody && typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : {};
  const normalizedEventId =
    typeof bodyCandidate.eventId === 'string' &&
    (bodyCandidate.eventId.trim() === '' || bodyCandidate.eventId.trim() === 'all')
      ? undefined
      : bodyCandidate.eventId;

  const parsed = reindexBodySchema.safeParse({
    ...bodyCandidate,
    eventId: normalizedEventId,
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid re-index request';
    return jsonError(firstIssue, 400);
  }

  const { eventId, includeFailed } = parsed.data;
  const statuses: Array<'pending' | 'failed'> = includeFailed
    ? ['pending', 'failed']
    : ['pending'];

  try {
    let countQuery = auth.ctx.supabase
      .from('uploads')
      .select('id', { count: 'exact', head: true })
      .eq('file_type', 'image')
      .in('indexing_status', statuses);

    if (eventId) {
      countQuery = countQuery.eq('event_id', eventId);
    }

    const { count, error: countError } = await countQuery;
    if (countError) {
      logger.error('Failed to count uploads eligible for face re-indexing', {
        route: 'POST /api/admin/faces/reindex',
        eventId: eventId ?? null,
        error: countError.message,
      });
      return jsonError('Failed to check pending uploads', 500);
    }

    const eligibleCount = count ?? 0;
    if (eligibleCount === 0) {
      return NextResponse.json({
        queued: 0,
        eventId: eventId ?? null,
        includeFailed,
        dispatched: false,
      });
    }

    try {
      await inngest.send(
        facesReindexRequestedEvent.create({
          ...(eventId ? { eventId } : {}),
          includeFailed,
        })
      );
    } catch (inngestErr) {
      logger.error('Failed to dispatch face re-indexing job to Inngest', {
        route: 'POST /api/admin/faces/reindex',
        eventId: eventId ?? null,
        eligibleCount,
        error: inngestErr instanceof Error ? inngestErr.message : String(inngestErr),
      });
      return jsonError('Background indexing service is currently unavailable', 502);
    }

    return NextResponse.json(
      {
        queued: eligibleCount,
        eventId: eventId ?? null,
        includeFailed,
        dispatched: true,
      },
      { status: 202 }
    );
  } catch (error) {
    logger.error('Unexpected error dispatching face re-index request', {
      route: 'POST /api/admin/faces/reindex',
      eventId: eventId ?? null,
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonError('Failed to start face re-indexing', 500);
  }
}
