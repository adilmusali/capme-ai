import { NextRequest, NextResponse } from 'next/server';
import { fetchClaimById, updateClaimStatus } from '@/lib/claims-api';
import { fetchEventFromSupabase } from '@/lib/events-api';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

const ALLOWED_STATUSES = ['approved', 'rejected', 'paid'] as const;

/**
 * Update a claim's status. Allowed if current user is admin or organizer of the claim's event.
 * Body: { status: "approved" | "rejected" | "paid" }
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!id) {
    return jsonError('Claim id required', 400);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const status = typeof body.status === 'string' ? body.status : '';
    if (!ALLOWED_STATUSES.includes(status as (typeof ALLOWED_STATUSES)[number])) {
      return jsonError('Invalid status', 400);
    }

    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const claim = await fetchClaimById(id, supabase);
    if (!claim) {
      return jsonError('Claim not found', 404);
    }

    const event = await fetchEventFromSupabase(claim.eventId);
    if (!event) {
      return jsonError('Event not found', 404);
    }

    const { data: profile } = await (supabase as any)
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single();

    const isAdmin = profile?.role === 'admin' && profile?.status === 'active';
    const isOrganizer = event.organizerId === user.id;
    if (!isAdmin && !isOrganizer) {
      return jsonError('Forbidden', 403);
    }

    const updated = await updateClaimStatus(id, status as 'approved' | 'rejected' | 'paid', supabase);
    if (!updated) {
      return jsonError('Failed to update claim', 500);
    }
    return NextResponse.json(updated);
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.error('PATCH /api/claims/[id] error:', err);
    }
    return jsonError('Failed to update claim', 500);
  }
}
