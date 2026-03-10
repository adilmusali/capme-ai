import { NextResponse } from 'next/server';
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
  revenue: number | null;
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
 * List all users (profiles) with simple stats for admin.
 * Admin only.
 */
export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    // Verify admin role
    const { data: adminProfile } = await (supabase as any)
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single();

    if (!adminProfile || adminProfile.role !== 'admin' || adminProfile.status !== 'active') {
      return jsonError('Forbidden', 403);
    }

    const { data: profiles, error: profilesError } = await (supabase as any)
      .from('profiles')
      .select('id, email, full_name, avatar_url, role, status, created_at, updated_at')
      .order('created_at', { ascending: false });

    if (profilesError) {
      if (process.env.NODE_ENV === 'development') {
        console.warn('Admin users fetch profiles error:', profilesError.message);
      }
      return jsonError('Failed to fetch users', 500);
    }

    if (!profiles || profiles.length === 0) {
      return NextResponse.json([]);
    }

    // Aggregate simple event stats per organizer_id (events created as organizer)
    const { data: statsRows } = await (supabase as any)
      .from('events_with_aggregates')
      .select('organizer_id')
      .not('organizer_id', 'is', null);

    const statsMap = new Map<string, { event_count: number }>();
    for (const row of (statsRows ?? []) as EventStatsRow[]) {
      if (!row.organizer_id) continue;
      const id = row.organizer_id;
      const existing = statsMap.get(id);
      if (existing) {
        existing.event_count += 1;
      } else {
        statsMap.set(id, { event_count: 1 });
      }
    }

    const users: AdminUser[] = (profiles as ProfileRow[]).map((p) =>
      mapProfileToAdminUser(p, statsMap)
    );

    return NextResponse.json(users);
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.error('GET /api/admin/users error:', err);
    }
    return jsonError('Failed to fetch users', 500);
  }
}

