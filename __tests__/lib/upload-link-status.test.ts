import { getGuestUploadLinkStatus } from '@/lib/upload-link-status';
import type { Event } from '@/lib/types';

const base: Event = {
  id: '1',
  name: 'E',
  date: '2026-01-01',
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

describe('getGuestUploadLinkStatus', () => {
  it('returns Open when unrestricted', () => {
    expect(getGuestUploadLinkStatus(base).kind).toBe('open');
  });

  it('returns disabled when uploads off', () => {
    expect(getGuestUploadLinkStatus({ ...base, uploadLinksEnabled: false }).kind).toBe('disabled');
  });

  it('returns passcode when required', () => {
    expect(
      getGuestUploadLinkStatus({ ...base, uploadPasscodeRequired: true }).kind
    ).toBe('passcode');
  });

  it('returns expired when uploadExpiresAt is in the past', () => {
    expect(
      getGuestUploadLinkStatus({
        ...base,
        uploadExpiresAt: '2000-01-01T00:00:00.000Z',
      }).kind
    ).toBe('expired');
  });

  it('returns expires_soon within 48h window', () => {
    const soon = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    expect(getGuestUploadLinkStatus({ ...base, uploadExpiresAt: soon }).kind).toBe('expires_soon');
  });

  it('returns limit_reached when uploads meet cap', () => {
    expect(
      getGuestUploadLinkStatus({
        ...base,
        uploads: 5,
        uploadMaxFilesTotal: 5,
      }).kind
    ).toBe('limit_reached');
  });

  it('prefers disabled over passcode when both apply', () => {
    expect(
      getGuestUploadLinkStatus({
        ...base,
        uploadLinksEnabled: false,
        uploadPasscodeRequired: true,
      }).kind
    ).toBe('disabled');
  });
});
