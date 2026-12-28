import {
  checkEnvReadiness,
  getPublicSupabaseEnv,
  getRekognitionConfig,
  getServiceRoleSupabaseEnv,
  isRekognitionConfigured,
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

  it('validates AWS Rekognition config with safe defaults and threshold clamping', () => {
    expect(isRekognitionConfigured({ NODE_ENV: 'test' })).toBe(false);

    const defaults = getRekognitionConfig({
      NODE_ENV: 'test',
      AWS_REKOGNITION_REGION: 'us-east-1',
      AWS_ACCESS_KEY_ID: 'AKIAEXAMPLE',
      AWS_SECRET_ACCESS_KEY: 'secret-value',
    });
    expect(defaults).toEqual({
      region: 'us-east-1',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'secret-value',
      collectionPrefix: 'capme-event',
      matchThreshold: 85,
    });

    const clampedHigh = getRekognitionConfig({
      NODE_ENV: 'test',
      AWS_REKOGNITION_REGION: 'eu-west-1',
      AWS_ACCESS_KEY_ID: 'AKIAEXAMPLE',
      AWS_SECRET_ACCESS_KEY: 'secret-value',
      AWS_REKOGNITION_COLLECTION_PREFIX: 'capme-prod_v1',
      AWS_REKOGNITION_MATCH_THRESHOLD: '120',
    });
    expect(clampedHigh.collectionPrefix).toBe('capme-prod_v1');
    expect(clampedHigh.matchThreshold).toBe(99);

    const clampedLow = getRekognitionConfig({
      NODE_ENV: 'test',
      AWS_REKOGNITION_REGION: 'eu-west-1',
      AWS_ACCESS_KEY_ID: 'AKIAEXAMPLE',
      AWS_SECRET_ACCESS_KEY: 'secret-value',
      AWS_REKOGNITION_MATCH_THRESHOLD: '10',
    });
    expect(clampedLow.matchThreshold).toBe(50);

    const nonNumeric = getRekognitionConfig({
      NODE_ENV: 'test',
      AWS_REKOGNITION_REGION: 'eu-west-1',
      AWS_ACCESS_KEY_ID: 'AKIAEXAMPLE',
      AWS_SECRET_ACCESS_KEY: 'secret-value',
      AWS_REKOGNITION_MATCH_THRESHOLD: 'not-a-number',
    });
    expect(nonNumeric.matchThreshold).toBe(85);
  });

  it('rejects missing credentials or invalid Rekognition collection prefixes', () => {
    expect(() =>
      getRekognitionConfig({
        NODE_ENV: 'test',
        AWS_REKOGNITION_REGION: 'us-east-1',
      })
    ).toThrow(/AWS_ACCESS_KEY_ID/);

    expect(() =>
      getRekognitionConfig({
        NODE_ENV: 'test',
        AWS_REKOGNITION_REGION: 'us-east-1',
        AWS_ACCESS_KEY_ID: 'AKIAEXAMPLE',
        AWS_SECRET_ACCESS_KEY: 'secret-value',
        AWS_REKOGNITION_COLLECTION_PREFIX: 'bad prefix/with spaces',
      })
    ).toThrow(/AWS_REKOGNITION_COLLECTION_PREFIX/);
  });
});
