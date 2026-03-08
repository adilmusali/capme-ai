import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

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
 * List organizers (profiles with role=organizer) with event counts and total revenue.
 * Admin only.
 */
export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    // Fetch admin profile to verify admin role
    const { data: adminProfile } = await (supabase as any)
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single();

    if (!adminProfile || adminProfile.role !== 'admin' || adminProfile.status !== 'active') {
      return jsonError('Forbidden', 403);
    }

    // Fetch organizers (profiles with role=organizer)
    const { data: profiles, error: profilesError } = await (supabase as any)
      .from('profiles')
      .select('id, email, full_name, avatar_url, role, status, created_at')
      .eq('role', 'organizer')
      .order('created_at', { ascending: false });

    if (profilesError) {
      if (process.env.NODE_ENV === 'development') {
        console.warn('Admin organizers fetch profiles error:', profilesError.message);
      }
      return jsonError('Failed to fetch organizers', 500);
    }

    if (!profiles || profiles.length === 0) {
      return NextResponse.json([]);
    }

    // Fetch organizer stats from events_with_aggregates (event count, revenue per organizer)
    const { data: statsRows } = await (supabase as any)
      .from('events_with_aggregates')
      .select('organizer_id, revenue')
      .not('organizer_id', 'is', null);

    // Aggregate by organizer_id
    const statsMap = new Map<string, { event_count: number; total_revenue: number }>();
    for (const row of statsRows ?? []) {
      const id = row.organizer_id as string;
      const revenue = Number(row.revenue ?? 0);
      const existing = statsMap.get(id);
      if (existing) {
        existing.event_count += 1;
        existing.total_revenue += revenue;
      } else {
        statsMap.set(id, { event_count: 1, total_revenue: revenue });
      }
    }

    const organizers: OrganizerWithStats[] = (profiles ?? []).map((p: any) => {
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
      console.error('GET /api/admin/organizers error:', err);
    }
    return jsonError('Failed to fetch organizers', 500);
  }
}
