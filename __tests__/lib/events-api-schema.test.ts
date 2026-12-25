import { updateEventBodySchema } from '@/lib/events-api-schema';

describe('updateEventBodySchema', () => {
  it('rejects empty body', () => {
    const r = updateEventBodySchema.safeParse({});
    expect(r.success).toBe(false);
  });

  it('accepts only uploadLinksEnabled', () => {
    const r = updateEventBodySchema.safeParse({ uploadLinksEnabled: false });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.uploadLinksEnabled).toBe(false);
  });

  it('accepts guest upload policy fields together', () => {
    const r = updateEventBodySchema.safeParse({
      uploadLinksEnabled: true,
      uploadExpiresAt: '2030-06-01T12:00:00.000Z',
      uploadMaxFilesTotal: 100,
      uploadPasscode: 'hunter2',
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.uploadMaxFilesTotal).toBe(100);
      expect(r.data.uploadPasscode).toBe('hunter2');
    }
  });

  it('accepts null to clear expiry, cap, and passcode', () => {
    const r = updateEventBodySchema.safeParse({
      uploadExpiresAt: null,
      uploadMaxFilesTotal: null,
      uploadPasscode: null,
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.uploadExpiresAt).toBeNull();
      expect(r.data.uploadMaxFilesTotal).toBeNull();
      expect(r.data.uploadPasscode).toBeNull();
    }
  });

  it('coerces numeric uploadMaxFilesTotal from string JSON', () => {
    const r = updateEventBodySchema.safeParse({ uploadMaxFilesTotal: '10' as unknown as number });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.uploadMaxFilesTotal).toBe(10);
  });

  it('rejects non-datetime strings for uploadExpiresAt', () => {
    const r = updateEventBodySchema.safeParse({ uploadExpiresAt: 'not-a-date' });
    expect(r.success).toBe(false);
  });
});
