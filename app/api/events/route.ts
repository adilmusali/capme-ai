import { NextRequest, NextResponse } from 'next/server';
import { fetchEventsFromSupabase, insertEventIntoSupabase } from '@/lib/events-api';
import { createEventBodySchema } from '@/lib/events-api-schema';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

/**
 * Public API: list events for guest flows (find-photos, upload-event-photos).
 * No auth required.
 */
export async function GET() {
  try {
    const events = await fetchEventsFromSupabase();
    return NextResponse.json(events);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('GET /api/events error:', error);
    }
    return jsonError('Failed to fetch events', 500);
  }
}

/**
 * Create a new event. Requires authenticated user (RLS: authenticated can insert).
 * Body: { name: string, date: string, status?: 'active' | 'completed' | 'draft' }
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const { data: profileRow, error: profileError } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single();

    if (profileError || !profileRow) {
      return jsonError('Profile not found', 403);
    }

    const profile = profileRow as { role: string; status: string };
    const { role, status } = profile;
    const canCreateEvents =
      (role === 'organizer' || role === 'admin') && status === 'active';
    if (!canCreateEvents) {
      return jsonError('Only active organizers and admins can create events', 403);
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
        organizerId: user.id,
        budget: parsed.data.budget ?? null,
      },
      supabase
    );

    if (!event) {
      return jsonError('Failed to create event', 500);
    }

    return NextResponse.json(event, { status: 201 });
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('POST /api/events error:', error);
    }
    return jsonError('Failed to create event', 500);
  }
}
