import { NextRequest, NextResponse } from 'next/server';
import { fetchPublicEvents, insertEventIntoSupabase } from '@/lib/events-api';
import { createEventBodySchema } from '@/lib/events-api-schema';
import { requireRole } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';

/**
 * Public guest endpoint: lists active and completed events using safe public fields only.
 * Supports optional pagination via ?limit= and ?offset=.
 */
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const limitParam = searchParams.get('limit');
    const offsetParam = searchParams.get('offset');
    const limit = limitParam !== null ? Number(limitParam) : undefined;
    const offset = offsetParam !== null ? Number(offsetParam) : undefined;

    const events = await fetchPublicEvents({ limit, offset });
    return NextResponse.json(events);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Public events fetch failed', { route: 'GET /api/events', error });
    }
    return jsonError('Failed to fetch events', 500);
  }
}

/**
 * Creates a new event owned by the logged-in active organizer or admin.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireRole(['organizer', 'admin']);
    if ('response' in auth) {
      return auth.response;
    }

    const raw = await request.json().catch(() => ({}));
    const parsed = createEventBodySchema.safeParse(raw);
    if (!parsed.success) {
      const msg = parsed.error.flatten().formErrors[0] ?? parsed.error.message;
      return jsonError(msg || 'Invalid request body', 400);
    }

    const event = await insertEventIntoSupabase(
      {
        name: parsed.data.name,
        date: parsed.data.date,
        status: parsed.data.status,
        organizerId: auth.ctx.user.id,
        budget: parsed.data.budget ?? null,
      },
      auth.ctx.supabase
    );

    if (!event) {
      return jsonError('Failed to create event', 500);
    }

    return NextResponse.json(event, { status: 201 });
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Event creation failed', { route: 'POST /api/events', error });
    }
    return jsonError('Failed to create event', 500);
  }
}
