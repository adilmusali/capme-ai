import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type Profile = {
  role: string;
  status: string | null;
};

/**
 * Get the current user's profile (role, status) from server-side session.
 * Used after login to determine redirect - more reliable than client-side profile fetch.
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
        console.error('Profiles fetch error:', error.message, error.details);
      }
      return NextResponse.json(
        { error: 'Profile lookup failed', details: error?.message },
        { status: 500 }
      );
    }
    if (!profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    const typedProfile = profile as Profile;

    return NextResponse.json({ role: typedProfile.role, status: typedProfile.status });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch profile' }, { status: 500 });
  }
}
