import {
  checkEnvReadiness,
  getDownloadLinkTtlDays,
  getDownloadTokenSecret,
  getEmailConfig,
  getPublicSupabaseEnv,
  getRekognitionConfig,
  getServiceRoleSupabaseEnv,
  isEmailConfigured,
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

  it('validates DOWNLOAD_TOKEN_SECRET with dev fallback and production enforcement', () => {
    const devFallback = getDownloadTokenSecret({ NODE_ENV: 'development' });
    expect(devFallback.length).toBeGreaterThanOrEqual(32);

    expect(() => getDownloadTokenSecret({ NODE_ENV: 'production' })).toThrow(
      /DOWNLOAD_TOKEN_SECRET/
    );

    expect(() =>
      getDownloadTokenSecret({
        NODE_ENV: 'test',
        DOWNLOAD_TOKEN_SECRET: 'too-short-secret',
      })
    ).toThrow(/DOWNLOAD_TOKEN_SECRET/);

    const validSecret = 'a'.repeat(32);
    expect(
      getDownloadTokenSecret({
        NODE_ENV: 'production',
        DOWNLOAD_TOKEN_SECRET: `  ${validSecret}  `,
      })
    ).toBe(validSecret);
  });

  it('clamps DOWNLOAD_LINK_TTL_DAYS safely between 1 and 30 days', () => {
    expect(getDownloadLinkTtlDays({ NODE_ENV: 'test' })).toBe(7);
    expect(getDownloadLinkTtlDays({ NODE_ENV: 'test', DOWNLOAD_LINK_TTL_DAYS: '14' })).toBe(14);
    expect(getDownloadLinkTtlDays({ NODE_ENV: 'test', DOWNLOAD_LINK_TTL_DAYS: '0' })).toBe(1);
    expect(getDownloadLinkTtlDays({ NODE_ENV: 'test', DOWNLOAD_LINK_TTL_DAYS: '90' })).toBe(30);
    expect(getDownloadLinkTtlDays({ NODE_ENV: 'test', DOWNLOAD_LINK_TTL_DAYS: 'abc' })).toBe(7);
  });

  it('validates transactional email config and detects unconfigured environments', () => {
    expect(isEmailConfigured({ NODE_ENV: 'test' })).toBe(false);
    expect(
      isEmailConfigured({
        NODE_ENV: 'test',
        RESEND_API_KEY: 're_test_123',
      })
    ).toBe(false);
    expect(
      isEmailConfigured({
        NODE_ENV: 'test',
        RESEND_API_KEY: 're_test_123',
        EMAIL_FROM: 'Capme AI <photos@capme.ai>',
      })
    ).toBe(true);

    expect(
      getEmailConfig({
        NODE_ENV: 'test',
        RESEND_API_KEY: 're_test_123',
        EMAIL_FROM: 'Capme AI <photos@capme.ai>',
        EMAIL_REPLY_TO: 'support@capme.ai',
      })
    ).toEqual({
      apiKey: 're_test_123',
      from: 'Capme AI <photos@capme.ai>',
      replyTo: 'support@capme.ai',
    });

    expect(() =>
      getEmailConfig({
        NODE_ENV: 'test',
        RESEND_API_KEY: 're_test_123',
        EMAIL_FROM: 'not-an-email',
      })
    ).toThrow(/EMAIL_FROM/);

    expect(() =>
      getEmailConfig({
        NODE_ENV: 'test',
        RESEND_API_KEY: 're_test_123',
        EMAIL_FROM: 'photos@capme.ai',
        EMAIL_REPLY_TO: 'invalid-reply-to',
      })
    ).toThrow(/EMAIL_REPLY_TO/);
  });
});
