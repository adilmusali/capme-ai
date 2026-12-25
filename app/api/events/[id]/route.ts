import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import {
  fetchEventFromSupabase,
  fetchPublicEventById,
  setEventUploadPasscodeHash,
  updateEventInSupabase,
} from '@/lib/events-api';
import { updateEventBodySchema } from '@/lib/events-api-schema';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/api-auth';
import { isValidUuid } from '@/lib/upload-validation';
import { jsonError } from '@/lib/api-response';

/**
 * Public guest endpoint: returns one active or completed event with safe fields only.
 * Draft events and financial metrics are never exposed here.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('Invalid event id', 400);
  }

  try {
    const event = await fetchPublicEventById(id);
    if (!event) {
      return jsonError('Event not found', 404);
    }
    return NextResponse.json(event);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('GET /api/events/[id] error:', error);
    }
    return jsonError('Failed to fetch event', 500);
  }
}

/**
 * Updates an event and its guest upload policy.
 * Requires an active admin or the active organizer who owns the event.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('Invalid event id', 400);
  }

  try {
    const auth = await requireRole(['organizer', 'admin']);
    if ('response' in auth) {
      return auth.response;
    }

    const raw = await request.json().catch(() => ({}));
    const parsed = updateEventBodySchema.safeParse(raw);
    if (!parsed.success) {
      const msg = parsed.error.flatten().formErrors[0] ?? parsed.error.message;
      return jsonError(msg || 'Invalid request body', 400);
    }

    const existing = await fetchEventFromSupabase(id, auth.ctx.supabase);
    if (!existing) {
      return jsonError('Event not found', 404);
    }

    const isAdmin = auth.ctx.profile.role === 'admin';
    const isOwner = existing.organizerId === auth.ctx.user.id;
    if (!isAdmin && !isOwner) {
      return jsonError('You do not have permission to update this event', 403);
    }

    const { uploadPasscode, ...eventFields } = parsed.data;

    // Update the public.events row through the caller's RLS-enforced client
    if (Object.keys(eventFields).length > 0) {
      const updated = await updateEventInSupabase(id, eventFields, auth.ctx.supabase);
      if (!updated) {
        return jsonError('Failed to update event', 500);
      }
    }

    // Store or clear the hashed passcode in the private event_upload_secrets table
    if (uploadPasscode !== undefined) {
      const trimmed = typeof uploadPasscode === 'string' ? uploadPasscode.trim() : '';
      const passcodeHash =
        uploadPasscode === null || trimmed === '' ? null : await bcrypt.hash(trimmed, 10);

      const secretSaved = await setEventUploadPasscodeHash(
        id,
        passcodeHash,
        createServiceRoleClient()
      );
      if (!secretSaved) {
        return jsonError('Failed to update upload passcode', 500);
      }
    }

    const refreshed = await fetchEventFromSupabase(id, auth.ctx.supabase);
    if (!refreshed) {
      return jsonError('Failed to load updated event', 500);
    }

    return NextResponse.json(refreshed);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('PATCH /api/events/[id] error:', error);
    }
    return jsonError('Failed to update event', 500);
  }
}
