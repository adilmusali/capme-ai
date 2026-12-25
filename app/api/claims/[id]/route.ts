import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { fetchClaimById, updateClaimStatus } from '@/lib/claims-api';
import { fetchEventFromSupabase } from '@/lib/events-api';
import { requireRole } from '@/lib/api-auth';
import { isValidUuid } from '@/lib/upload-validation';
import { jsonError } from '@/lib/api-response';

/** Only manual approval or rejection is allowed here; paid/refunded comes from Stripe webhooks. */
const updateClaimStatusSchema = z.object({
  status: z.enum(['approved', 'rejected']),
});

/**
 * Updates a claim's review status (approved or rejected).
 * Allowed only for active admins or the active organizer who owns the claim's event.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('Invalid claim id', 400);
  }

  try {
    const auth = await requireRole(['organizer', 'admin']);
    if ('response' in auth) {
      return auth.response;
    }

    const raw = await request.json().catch(() => ({}));
    const parsed = updateClaimStatusSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonError('Invalid status. Allowed values: approved, rejected.', 400);
    }

    const claim = await fetchClaimById(id, auth.ctx.supabase);
    if (!claim) {
      return jsonError('Claim not found', 404);
    }

    const event = await fetchEventFromSupabase(claim.eventId, auth.ctx.supabase);
    if (!event) {
      return jsonError('Event not found', 404);
    }

    const isAdmin = auth.ctx.profile.role === 'admin';
    const isOwner = event.organizerId === auth.ctx.user.id;
    if (!isAdmin && !isOwner) {
      return jsonError('Forbidden', 403);
    }

    const updated = await updateClaimStatus(id, parsed.data.status, auth.ctx.supabase);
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
