import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';

export interface OrganizerWithStats {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: string;
  status: string;
  created_at: string;
  event_count: number;
  total_revenue: number;
}

/**
 * Lists organizers with their event counts and total revenue. Admin only.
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
      .select('id, email, full_name, avatar_url, role, status, created_at')
      .eq('role', 'organizer')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (profilesError) {
      if (process.env.NODE_ENV === 'development') {
        logger.warn('Admin organizers fetch profiles error', {
      route: 'GET /api/admin/organizers',
      error: profilesError.message,
    });
      }
      return jsonError('Failed to fetch organizers', 500);
    }

    if (!profiles || profiles.length === 0) {
      return NextResponse.json([]);
    }

    const organizerIds = profiles.map((p) => p.id);
    const { data: statsRows } = await auth.ctx.supabase
      .from('events_with_aggregates')
      .select('organizer_id, revenue')
      .in('organizer_id', organizerIds);

    const statsMap = new Map<string, { event_count: number; total_revenue: number }>();
    for (const row of statsRows ?? []) {
      if (!row.organizer_id) continue;
      const revenue = Number(row.revenue ?? 0);
      const existing = statsMap.get(row.organizer_id);
      if (existing) {
        existing.event_count += 1;
        existing.total_revenue += revenue;
      } else {
        statsMap.set(row.organizer_id, { event_count: 1, total_revenue: revenue });
      }
    }

    const organizers: OrganizerWithStats[] = profiles.map((p) => {
      const stats = statsMap.get(p.id) ?? { event_count: 0, total_revenue: 0 };
      return {
        id: p.id,
        email: p.email,
        full_name: p.full_name,
        avatar_url: p.avatar_url,
        role: p.role,
        status: p.status,
        created_at: p.created_at,
        event_count: stats.event_count,
        total_revenue: stats.total_revenue,
      };
    });

    return NextResponse.json(organizers);
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Admin organizers fetch failed', { route: 'GET /api/admin/organizers', error: err });
    }
    return jsonError('Failed to fetch organizers', 500);
  }
}
