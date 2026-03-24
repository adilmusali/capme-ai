import bcrypt from 'bcryptjs';
import {
  evaluateUploadPolicy,
  httpStatusForUploadPolicy,
  verifyUploadPasscode,
} from '@/lib/upload-policy';

const base = {
  uploadLinksEnabled: true,
  uploadExpiresAt: null as string | null,
  uploadMaxFilesTotal: null as number | null,
  currentUploadCount: 0,
  incomingFileCount: 1,
  uploadPasscodeRequired: false,
  uploadPasscodeHash: null as string | null,
  passcodePlain: null as string | null,
};

describe('evaluateUploadPolicy', () => {
  it('returns ok when policy is wide open', async () => {
    await expect(evaluateUploadPolicy(base)).resolves.toEqual({ ok: true });
  });

  it('returns upload_disabled when links disabled', async () => {
    const r = await evaluateUploadPolicy({ ...base, uploadLinksEnabled: false });
    expect(r).toEqual({
      ok: false,
      code: 'upload_disabled',
      message: expect.any(String),
    });
  });

  it('returns upload_expired when now is past uploadExpiresAt', async () => {
    const r = await evaluateUploadPolicy({
      ...base,
      uploadExpiresAt: '2020-01-01T00:00:00.000Z',
      now: new Date('2021-01-01T00:00:00.000Z'),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('upload_expired');
  });

  it('returns ok when before expiry', async () => {
    const r = await evaluateUploadPolicy({
      ...base,
      uploadExpiresAt: '2030-01-01T00:00:00.000Z',
      now: new Date('2021-01-01T00:00:00.000Z'),
    });
    expect(r).toEqual({ ok: true });
  });

  it('returns upload_limit_reached when over cap', async () => {
    const r = await evaluateUploadPolicy({
      ...base,
      uploadMaxFilesTotal: 5,
      currentUploadCount: 5,
      incomingFileCount: 1,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('upload_limit_reached');
  });

  it('returns ok at exact cap', async () => {
    const r = await evaluateUploadPolicy({
      ...base,
      uploadMaxFilesTotal: 5,
      currentUploadCount: 4,
      incomingFileCount: 1,
    });
    expect(r).toEqual({ ok: true });
  });

  it('returns passcode_required when passcode required but missing', async () => {
    const r = await evaluateUploadPolicy({
      ...base,
      uploadPasscodeRequired: true,
      uploadPasscodeHash: await bcrypt.hash('secret', 4),
      passcodePlain: '',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('upload_passcode_required');
  });

  it('returns passcode_invalid when wrong passcode', async () => {
    const hash = await bcrypt.hash('right', 4);
    const r = await evaluateUploadPolicy({
      ...base,
      uploadPasscodeRequired: true,
      uploadPasscodeHash: hash,
      passcodePlain: 'wrong',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('upload_passcode_invalid');
  });

  it('returns ok when passcode matches', async () => {
    const hash = await bcrypt.hash('secret', 4);
    const r = await evaluateUploadPolicy({
      ...base,
      uploadPasscodeRequired: true,
      uploadPasscodeHash: hash,
      passcodePlain: 'secret',
    });
    expect(r).toEqual({ ok: true });
  });

  it('returns passcode_invalid when hash missing but passcode required and plain sent', async () => {
    const r = await evaluateUploadPolicy({
      ...base,
      uploadPasscodeRequired: true,
      uploadPasscodeHash: null,
      passcodePlain: 'anything',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('upload_passcode_invalid');
  });

  it('treats max total 0 as no room for new uploads', async () => {
    const r = await evaluateUploadPolicy({
      ...base,
      uploadMaxFilesTotal: 0,
      currentUploadCount: 0,
      incomingFileCount: 1,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('upload_limit_reached');
  });

  it('allows upload when max is 0 and incoming is 0', async () => {
    const r = await evaluateUploadPolicy({
      ...base,
      uploadMaxFilesTotal: 0,
      currentUploadCount: 0,
      incomingFileCount: 0,
    });
    expect(r).toEqual({ ok: true });
  });

  it('returns upload_expired for invalid expiry timestamp string', async () => {
    const r = await evaluateUploadPolicy({
      ...base,
      uploadExpiresAt: 'not-a-date',
      now: new Date('2025-01-01T00:00:00.000Z'),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('upload_expired');
  });
});

describe('httpStatusForUploadPolicy', () => {
  it('uses 429 for limit reached', () => {
    expect(httpStatusForUploadPolicy('upload_limit_reached')).toBe(429);
  });
  it('uses 403 for other policy codes', () => {
    expect(httpStatusForUploadPolicy('upload_expired')).toBe(403);
  });
});

describe('verifyUploadPasscode', () => {
  it('compares bcrypt hashes', async () => {
    const hash = await bcrypt.hash('x', 4);
    await expect(verifyUploadPasscode('x', hash)).resolves.toBe(true);
    await expect(verifyUploadPasscode('y', hash)).resolves.toBe(false);
  });
});
