import { GET as healthGet } from '@/app/api/health/route';
import { checkEnvReadiness } from '@/lib/env';
import { createServiceRoleClient } from '@/lib/supabase/server';

jest.mock('@/lib/env', () => ({
  checkEnvReadiness: jest.fn(),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: jest.fn(),
}));

describe('GET /api/health', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 200 with ok status and no-store header when env and database are healthy', async () => {
    (checkEnvReadiness as jest.Mock).mockReturnValue({
      ok: true,
      missing: [],
      invalid: [],
    });

    const limit = jest.fn().mockResolvedValue({ error: null });
    const select = jest.fn().mockReturnValue({ limit });
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({ select }),
    });

    const res = await healthGet();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(body.status).toBe('ok');
    expect(body.checks).toEqual({ env: 'ok', database: 'ok' });
    expect(typeof body.timestamp).toBe('string');
  });

  it('returns 503 degraded when required env variables are missing', async () => {
    (checkEnvReadiness as jest.Mock).mockReturnValue({
      ok: false,
      missing: ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'],
      invalid: [],
    });

    const res = await healthGet();
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.status).toBe('degraded');
    expect(body.checks).toEqual({ env: 'degraded', database: 'skipped' });
    expect(createServiceRoleClient).not.toHaveBeenCalled();
  });

  it('returns 503 degraded when database ping fails without leaking internal errors', async () => {
    (checkEnvReadiness as jest.Mock).mockReturnValue({
      ok: true,
      missing: [],
      invalid: [],
    });

    const limit = jest.fn().mockResolvedValue({
      error: { message: 'secret postgres connection string failure' },
    });
    const select = jest.fn().mockReturnValue({ limit });
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({ select }),
    });

    const res = await healthGet();
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.status).toBe('degraded');
    expect(body.checks).toEqual({ env: 'ok', database: 'degraded' });
    expect(JSON.stringify(body)).not.toContain('postgres');
  });
});
