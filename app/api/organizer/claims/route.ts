import { NextRequest, NextResponse } from 'next/server';
import { fetchClaimsForOrganizer } from '@/lib/claims-api';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

/**
 * List claims for the current organizer's events only.
 * Query: eventId (optional), status (optional).
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const { data: profile } = await (supabase as any)
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single();

    if (!profile || profile.role !== 'organizer' || profile.status !== 'active') {
      return jsonError('Forbidden', 403);
    }

    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get('eventId') ?? undefined;
    const status = searchParams.get('status') ?? undefined;

    const claims = await fetchClaimsForOrganizer(
      user.id,
      { eventId: eventId || null, status: status || null },
      supabase
    );
    return NextResponse.json(claims);
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.error('GET /api/organizer/claims error:', err);
    }
    return jsonError('Failed to fetch claims', 500);
  }
}
