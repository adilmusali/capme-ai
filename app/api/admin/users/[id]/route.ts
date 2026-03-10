import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';
import type { AdminUser } from '@/lib/admin-users-storage';

interface ProfileRow {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: string;
  status: string;
  created_at: string | null;
  updated_at: string | null;
}

interface EventStatsRow {
  organizer_id: string | null;
}

function mapProfileToAdminUser(
  profile: ProfileRow,
  statsMap: Map<string, { event_count: number }>
): AdminUser {
  const stats = statsMap.get(profile.id) ?? { event_count: 0 };
  const created = profile.created_at ?? new Date().toISOString();
  const updated = profile.updated_at ?? created;

  return {
    id: profile.id,
    name: profile.full_name || profile.email || 'Unknown user',
    email: profile.email || '',
    role: (profile.role as AdminUser['role']) ?? 'user',
    status: (profile.status as AdminUser['status']) ?? 'active',
    eventsCount: stats.event_count,
    joinDate: created.slice(0, 10),
    last_login: updated,
    avatar: profile.avatar_url || undefined,
  };
}

/**
 * Update a user's role/status/name/email for admin.
 * Admin only.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const { data: adminProfile } = await (supabase as any)
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single();

    if (!adminProfile || adminProfile.role !== 'admin' || adminProfile.status !== 'active') {
      return jsonError('Forbidden', 403);
    }

    const id = params.id;
    if (!id) {
      return jsonError('Missing user id', 400);
    }

    const body = await request.json().catch(() => ({}));
    const patch: Partial<ProfileRow> = {};
    if (typeof body.name === 'string') {
      patch.full_name = body.name.trim();
    }
    if (typeof body.email === 'string') {
      patch.email = body.email.trim().toLowerCase();
    }
    if (typeof body.role === 'string') {
      patch.role = body.role;
    }
    if (typeof body.status === 'string') {
      patch.status = body.status;
    }

    if (Object.keys(patch).length === 0) {
      return jsonError('No fields to update', 400);
    }

    const { data: updatedProfile, error: updateError } = await (supabase as any)
      .from('profiles')
      .update(patch)
      .eq('id', id)
      .select('id, email, full_name, avatar_url, role, status, created_at, updated_at')
      .single();

    if (updateError || !updatedProfile) {
      if (process.env.NODE_ENV === 'development' && updateError) {
        console.warn('Admin users update profile error:', updateError.message);
      }
      return jsonError('Failed to update user', 500);
    }

    // Recompute simple event stats for this user (as organizer)
    const { data: statsRows } = await (supabase as any)
      .from('events_with_aggregates')
      .select('organizer_id')
      .eq('organizer_id', id);

    const statsMap = new Map<string, { event_count: number }>();
    let count = 0;
    for (const row of (statsRows ?? []) as EventStatsRow[]) {
      if (row.organizer_id === id) count += 1;
    }
    statsMap.set(id, { event_count: count });

    const userDto = mapProfileToAdminUser(updatedProfile as ProfileRow, statsMap);
    return NextResponse.json(userDto);
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.error('PATCH /api/admin/users/[id] error:', err);
    }
    return jsonError('Failed to update user', 500);
  }
}

