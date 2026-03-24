import { jsonFromUploadPolicyResult, jsonUploadPolicyError } from '@/lib/api-response';

describe('jsonUploadPolicyError', () => {
  it('returns 403 and structured JSON for non-limit codes', async () => {
    const res = jsonUploadPolicyError('upload_expired', 'Link expired');
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).toEqual({ error: 'Link expired', code: 'upload_expired' });
  });

  it('returns 429 for upload_limit_reached', async () => {
    const res = jsonUploadPolicyError('upload_limit_reached', 'Full');
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.code).toBe('upload_limit_reached');
  });
});

describe('jsonFromUploadPolicyResult', () => {
  it('returns null when policy ok', () => {
    expect(jsonFromUploadPolicyResult({ ok: true })).toBeNull();
  });

  it('returns NextResponse when policy failed', async () => {
    const res = jsonFromUploadPolicyResult({
      ok: false,
      code: 'upload_passcode_invalid',
      message: 'Invalid passcode.',
    });
    expect(res).not.toBeNull();
    expect(res!.status).toBe(403);
    expect(await res!.json()).toMatchObject({
      code: 'upload_passcode_invalid',
      error: 'Invalid passcode.',
    });
  });
});
