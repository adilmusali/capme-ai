import {
  getGuestUploadBlockedReason,
  parseGuestUploadApiError,
} from '@/lib/guest-upload-policy-ui';
import type { Event } from '@/lib/types';

const baseEvent: Event = {
  id: 'e1',
  name: 'Test',
  date: '2025-01-01',
  status: 'active',
  uploads: 0,
  claims: 0,
  revenue: 0,
  qrCode: '',
  qrScans: 0,
  uploadExpiresAt: null,
  uploadMaxFilesTotal: null,
  uploadLinksEnabled: true,
  uploadPasscodeRequired: false,
};

describe('getGuestUploadBlockedReason', () => {
  it('returns null when uploads are allowed', () => {
    expect(getGuestUploadBlockedReason(baseEvent)).toBeNull();
  });

  it('returns upload_disabled', () => {
    expect(
      getGuestUploadBlockedReason({ ...baseEvent, uploadLinksEnabled: false })
    ).toBe('upload_disabled');
  });

  it('returns upload_expired', () => {
    expect(
      getGuestUploadBlockedReason({
        ...baseEvent,
        uploadExpiresAt: '2000-01-01T00:00:00.000Z',
      })
    ).toBe('upload_expired');
  });

  it('returns upload_limit_reached', () => {
    expect(
      getGuestUploadBlockedReason({
        ...baseEvent,
        uploads: 10,
        uploadMaxFilesTotal: 10,
      })
    ).toBe('upload_limit_reached');
  });
});

describe('parseGuestUploadApiError', () => {
  it('parses policy-shaped JSON', () => {
    expect(
      parseGuestUploadApiError({
        error: 'The upload link has expired.',
        code: 'upload_expired',
      })
    ).toEqual({
      code: 'upload_expired',
      message: 'The upload link has expired.',
    });
  });

  it('parses upload_limit_reached (429 body)', () => {
    expect(
      parseGuestUploadApiError({
        error: 'This event has reached its upload limit.',
        code: 'upload_limit_reached',
      })?.code
    ).toBe('upload_limit_reached');
  });

  it('parses passcode errors', () => {
    expect(
      parseGuestUploadApiError({
        error: 'Invalid passcode.',
        code: 'upload_passcode_invalid',
      })?.code
    ).toBe('upload_passcode_invalid');
  });

  it('returns null without code', () => {
    expect(parseGuestUploadApiError({ error: 'oops' })).toBeNull();
  });
});
