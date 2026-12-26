import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';
import type { AdminUser } from '@/lib/admin-users-storage';
import type { Database } from '@/lib/supabase';

type ProfileRow = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'email' | 'full_name' | 'avatar_url' | 'role' | 'status' | 'created_at' | 'updated_at'
>;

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
 * Lists user profiles with event counts for active admins (bounded to 500 rows max).
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(['admin']);
    if ('response' in auth) {
      return auth.response;
    }

    const limitParam = request.nextUrl.searchParams.get('limit');
    const parsedLimit = limitParam !== null ? Number(limitParam) : 200;
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(Math.floor(parsedLimit), 1), 500)
      : 200;

    const { data: profiles, error: profilesError } = await auth.ctx.supabase
      .from('profiles')
      .select('id, email, full_name, avatar_url, role, status, created_at, updated_at')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (profilesError) {
      if (process.env.NODE_ENV === 'development') {
        logger.warn('Admin users fetch profiles error', {
      route: 'GET /api/admin/users',
      error: profilesError.message,
    });
      }
      return jsonError('Failed to fetch users', 500);
    }

    if (!profiles || profiles.length === 0) {
      return NextResponse.json([]);
    }

    const userIds = profiles.map((p) => p.id);
    const { data: statsRows } = await auth.ctx.supabase
      .from('events_with_aggregates')
      .select('organizer_id')
      .in('organizer_id', userIds);

    const statsMap = new Map<string, { event_count: number }>();
    for (const row of statsRows ?? []) {
      if (!row.organizer_id) continue;
      const existing = statsMap.get(row.organizer_id);
      if (existing) {
        existing.event_count += 1;
      } else {
        statsMap.set(row.organizer_id, { event_count: 1 });
      }
    }

    const users: AdminUser[] = profiles.map((p) => mapProfileToAdminUser(p, statsMap));
    return NextResponse.json(users);
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Admin users fetch failed', { route: 'GET /api/admin/users', error: err });
    }
    return jsonError('Failed to fetch users', 500);
  }
}
