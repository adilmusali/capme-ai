import { NextResponse } from 'next/server';
import { fetchEventsByOrganizerId } from '@/lib/events-api';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

/**
 * List events for the current organizer only (organizer_id = auth.uid()).
 * Requires authenticated user.
 */
export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const events = await fetchEventsByOrganizerId(user.id, supabase);
    return NextResponse.json(events);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('GET /api/organizer/events error:', error);
    }
    return jsonError('Failed to fetch events', 500);
  }
}
