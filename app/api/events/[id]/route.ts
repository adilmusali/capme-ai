import { NextRequest, NextResponse } from 'next/server';
import { fetchEventFromSupabase, updateEventInSupabase } from '@/lib/events-api';
import { updateEventBodySchema } from '@/lib/events-api-schema';
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

/**
 * Public API: get a single event by id (e.g. for validating upload links).
 * Response includes guest-safe upload policy: uploadExpiresAt, uploadMaxFilesTotal,
 * uploadLinksEnabled, uploadPasscodeRequired (never includes passcode or hash).
 * No auth required.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!id) {
    return jsonError('Event id required', 400);
  }

  try {
    const event = await fetchEventFromSupabase(id);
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
 * Update an event by id. Requires authenticated user (RLS: authenticated can update).
 * Body: { name?: string, date?: string, status?: 'active' | 'completed' | 'draft' }
 * At least one field required.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!id) {
    return jsonError('Event id required', 400);
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const raw = await request.json().catch(() => ({}));
    const parsed = updateEventBodySchema.safeParse(raw);
    if (!parsed.success) {
      const msg = parsed.error.flatten().formErrors[0] ?? parsed.error.message;
      return jsonError(msg || 'Invalid request body', 400);
    }

    const existing = await fetchEventFromSupabase(id);
    if (!existing) {
      return jsonError('Event not found', 404);
    }
    const { data: profile } = await (supabase as any)
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();
    const isOrganizer = existing.organizerId === user.id;
    const isAdmin = profile?.role === 'admin';
    if (!isOrganizer && !isAdmin) {
      return jsonError('You do not have permission to update this event', 403);
    }

    const db = isAdmin ? createServiceRoleClient() : supabase;
    const event = await updateEventInSupabase(id, parsed.data, db);
    if (!event) {
      return jsonError('Failed to update event', 500);
    }

    return NextResponse.json(event);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('PATCH /api/events/[id] error:', error);
    }
    return jsonError('Failed to update event', 500);
  }
}
