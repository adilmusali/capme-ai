import { NextResponse } from 'next/server';
import { checkEnvReadiness } from '@/lib/env';
import { logger } from '@/lib/logger';
import { createServiceRoleClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

type CheckState = 'ok' | 'degraded' | 'skipped';

/**
 * Operational health endpoint for uptime probes and deployment smoke checks.
 * Never exposes secret values or raw internal error messages.
 */
export async function GET() {
  const envReadiness = checkEnvReadiness();
  const envState: CheckState = envReadiness.ok ? 'ok' : 'degraded';

  let databaseState: CheckState = 'skipped';
  const hasSupabaseConfig =
    !envReadiness.missing.includes('NEXT_PUBLIC_SUPABASE_URL') &&
    !envReadiness.invalid.includes('NEXT_PUBLIC_SUPABASE_URL') &&
    !envReadiness.missing.includes('SUPABASE_SERVICE_ROLE_KEY');

  if (hasSupabaseConfig) {
    try {
      const supabase = createServiceRoleClient();
      const { error } = await supabase
        .from('events')
        .select('id', { count: 'exact', head: true })
        .limit(1);

      if (error) {
        databaseState = 'degraded';
        logger.warn('Health check database ping failed', {
          route: 'GET /api/health',
          error: error.message,
        });
      } else {
        databaseState = 'ok';
      }
    } catch (err) {
      databaseState = 'degraded';
      logger.error('Health check database exception', {
        route: 'GET /api/health',
        error: err,
      });
    }
  }

  const healthy = envState === 'ok' && databaseState === 'ok';
  const version =
    process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ||
    process.env.npm_package_version ||
    'unknown';

  return NextResponse.json(
    {
      status: healthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      version,
      checks: {
        env: envState,
        database: databaseState,
      },
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
