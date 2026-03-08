import { NextResponse } from 'next/server';
import { fetchLatestSubscriptionByUserId } from '@/lib/subscriptions-api';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

/**
 * Get the current user's subscription (most recent, any status). Auth required.
 */
export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    const subscription = await fetchLatestSubscriptionByUserId(user.id, supabase);
    return NextResponse.json(subscription ?? null);
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.error('GET /api/subscriptions error:', err);
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch subscription' },
      { status: 500 }
    );
  }
}
