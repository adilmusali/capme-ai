import type { PublicEvent } from '@/lib/types';

/** ~48h window for “expires soon” on organizer badges */
const EXPIRES_SOON_MS = 48 * 60 * 60 * 1000;

export type GuestUploadLinkStatusKind =
  | 'open'
  | 'disabled'
  | 'expired'
  | 'expires_soon'
  | 'limit_reached'
  | 'passcode';

export type UploadLinkStatusEventFields = Pick<
  PublicEvent,
  'uploads' | 'uploadExpiresAt' | 'uploadMaxFilesTotal' | 'uploadLinksEnabled' | 'uploadPasscodeRequired'
>;

export function getGuestUploadLinkStatus(event: UploadLinkStatusEventFields): {
  label: string;
  kind: GuestUploadLinkStatusKind;
} {
  if (!event.uploadLinksEnabled) {
    return { label: 'Uploads off', kind: 'disabled' };
  }
  if (event.uploadExpiresAt) {
    const t = new Date(event.uploadExpiresAt).getTime();
    if (Number.isFinite(t)) {
      const now = Date.now();
      if (now > t) return { label: 'Expired', kind: 'expired' };
      if (t - now <= EXPIRES_SOON_MS) return { label: 'Expires soon', kind: 'expires_soon' };
    }
  }
  if (
    event.uploadMaxFilesTotal != null &&
    Number.isFinite(event.uploadMaxFilesTotal) &&
    event.uploads >= event.uploadMaxFilesTotal
  ) {
    return { label: 'Limit reached', kind: 'limit_reached' };
  }
  if (event.uploadPasscodeRequired) {
    return { label: 'Passcode', kind: 'passcode' };
  }
  return { label: 'Open', kind: 'open' };
}
