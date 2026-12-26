import {
  checkEnvReadiness,
  getPublicSupabaseEnv,
  getServiceRoleSupabaseEnv,
} from '@/lib/env';

describe('env validation helpers', () => {
  it('validates valid public Supabase env vars', () => {
    const result = getPublicSupabaseEnv({
      NODE_ENV: 'test',
      NEXT_PUBLIC_SUPABASE_URL: 'https://demo.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key-value',
    });

    expect(result).toEqual({
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key-value',
    });
  });

  it('rejects non-URL NEXT_PUBLIC_SUPABASE_URL without leaking values', () => {
    expect(() =>
      getPublicSupabaseEnv({
        NODE_ENV: 'test',
        NEXT_PUBLIC_SUPABASE_URL: 'not-a-valid-url',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'super-secret-anon',
      })
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it('validates service role env vars and rejects missing service key', () => {
    expect(() =>
      getServiceRoleSupabaseEnv({
        NODE_ENV: 'test',
        NEXT_PUBLIC_SUPABASE_URL: 'https://demo.supabase.co',
      })
    ).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);

    const ok = getServiceRoleSupabaseEnv({
      NODE_ENV: 'test',
      NEXT_PUBLIC_SUPABASE_URL: 'https://demo.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
    });
    expect(ok.serviceRoleKey).toBe('service-role-key');
  });

  it('reports missing and invalid variables cleanly in checkEnvReadiness', () => {
    const degraded = checkEnvReadiness({
      NODE_ENV: 'test',
      NEXT_PUBLIC_SUPABASE_URL: 'ftp://bad.example.com',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
    });

    expect(degraded.ok).toBe(false);
    expect(degraded.missing).toEqual(['SUPABASE_SERVICE_ROLE_KEY', 'STRIPE_SECRET_KEY']);
    expect(degraded.invalid).toEqual(['NEXT_PUBLIC_SUPABASE_URL']);

    const ready = checkEnvReadiness({
      NODE_ENV: 'test',
      NEXT_PUBLIC_SUPABASE_URL: 'https://demo.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'service',
      STRIPE_SECRET_KEY: 'sk_test_123',
    });
    expect(ready).toEqual({ ok: true, missing: [], invalid: [] });
  });
});
