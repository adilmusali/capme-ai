import type { PublicEvent } from '@/lib/types';
import {
  type UploadPolicyErrorCode,
  isUploadPolicyErrorCode,
} from '@/lib/upload-policy-codes';

export type GuestUploadPolicyEventFields = Pick<
  PublicEvent,
  'uploads' | 'uploadExpiresAt' | 'uploadMaxFilesTotal' | 'uploadLinksEnabled' | 'uploadPasscodeRequired'
>;

/** Client-side hint from the event response (the server still enforces every rule). */
export function getGuestUploadBlockedReason(
  event: GuestUploadPolicyEventFields
): UploadPolicyErrorCode | null {
  if (!event.uploadLinksEnabled) {
    return 'upload_disabled';
  }
  if (event.uploadExpiresAt) {
    const t = new Date(event.uploadExpiresAt).getTime();
    if (Number.isFinite(t) && Date.now() > t) {
      return 'upload_expired';
    }
  }
  if (
    event.uploadMaxFilesTotal != null &&
    Number.isFinite(event.uploadMaxFilesTotal) &&
    event.uploads >= event.uploadMaxFilesTotal
  ) {
    return 'upload_limit_reached';
  }
  return null;
}

export function parseGuestUploadApiError(data: unknown): {
  code: UploadPolicyErrorCode;
  message: string;
} | null {
  if (!data || typeof data !== 'object') return null;
  const rec = data as Record<string, unknown>;
  const message = typeof rec.error === 'string' ? rec.error : '';
  if (!message) return null;
  const code = rec.code;
  if (!isUploadPolicyErrorCode(code)) return null;
  return { code, message };
}

export function guestUploadBlockedTitle(code: UploadPolicyErrorCode): string {
  switch (code) {
    case 'upload_disabled':
      return 'Uploads are turned off';
    case 'upload_expired':
      return 'This upload link has expired';
    case 'upload_limit_reached':
      return 'Upload limit reached';
    case 'upload_passcode_required':
      return 'Passcode required';
    case 'upload_passcode_invalid':
      return 'Wrong passcode';
    default:
      return 'Cannot upload';
  }
}

export function guestUploadBlockedDescription(
  code: UploadPolicyErrorCode,
  apiMessage?: string
): string {
  if (apiMessage && (code === 'upload_passcode_invalid' || code === 'upload_passcode_required')) {
    return apiMessage;
  }
  switch (code) {
    case 'upload_disabled':
      return 'The organizer has disabled new uploads for this event. Contact them if you need help.';
    case 'upload_expired':
      return 'The time window for guest uploads has closed. Ask the organizer for a new link if uploads should still be open.';
    case 'upload_limit_reached':
      return 'This event has already received the maximum number of photos. Thank you for participating.';
    case 'upload_passcode_required':
      return 'Enter the passcode provided by the event organizer, then try uploading again.';
    case 'upload_passcode_invalid':
      return 'That passcode is not correct. Check with the organizer and try again.';
    default:
      return apiMessage || 'Something went wrong. Please try again later.';
  }
}
