import { NextResponse } from 'next/server';
import { fetchLatestSubscriptionByUserId } from '@/lib/subscriptions-api';
import { requireActiveUser } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';

/**
 * Returns the logged-in active user's most recent subscription record.
 */
export async function GET() {
  try {
    const auth = await requireActiveUser();
    if ('response' in auth) {
      return auth.response;
    }

    const subscription = await fetchLatestSubscriptionByUserId(
      auth.ctx.user.id,
      auth.ctx.supabase
    );
    return NextResponse.json(subscription ?? null);
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Subscription fetch failed', {
      route: 'GET /api/subscriptions',
      error: err,
    });
    }
    return jsonError('Failed to fetch subscription', 500);
  }
}
