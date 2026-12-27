import { parseGuestUploadApiError } from '@/lib/guest-upload-policy-ui';
import type { UploadPolicyErrorCode } from '@/lib/upload-policy-codes';

export type GuestSingleUploadResult =
  | { ok: true }
  | {
      ok: false;
      message: string;
      policyError?: { code: UploadPolicyErrorCode; message: string };
    };

/**
 * POST one file to the guest upload endpoint. The API accepts multiple files
 * per request; sending one file enables per-file success/failure and retry.
 */
export async function postGuestEventSingleFile(
  eventId: string,
  file: File,
  options: {
    uploaderName?: string;
    uploaderEmail?: string;
    passcode?: string;
  }
): Promise<GuestSingleUploadResult> {
  const formData = new FormData();
  formData.append('files', file);
  const name = options.uploaderName?.trim();
  const email = options.uploaderEmail?.trim();
  const pass = options.passcode?.trim();
  if (name) formData.set('uploaderName', name);
  if (email) formData.set('uploaderEmail', email);
  if (pass) formData.set('passcode', pass);

  const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/uploads`, {
    method: 'POST',
    body: formData,
  });

  if (res.ok) {
    return { ok: true };
  }

  const data = await res.json().catch(() => ({}));
  const parsed = parseGuestUploadApiError(data);
  if (parsed) {
    return { ok: false, message: parsed.message, policyError: parsed };
  }
  const message =
    typeof (data as { error?: string })?.error === 'string'
      ? (data as { error: string }).error
      : 'Upload failed. Please try again.';
  return { ok: false, message };
}
