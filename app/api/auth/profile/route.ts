import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';

/**
 * Returns the logged-in user's role and status.
 * Intentionally allows non-active users so the login flow can redirect suspended accounts cleanly.
 */
export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { data: profile, error } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single();

    if (error) {
      if (process.env.NODE_ENV === 'development') {
        logger.error('Profile fetch failed', {
      route: 'GET /api/auth/profile',
      error: error.message,
      details: error.details,
    });
      }
      return NextResponse.json({ error: 'Profile lookup failed' }, { status: 500 });
    }
    if (!profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    return NextResponse.json({ role: profile.role, status: profile.status });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch profile' }, { status: 500 });
  }
}
