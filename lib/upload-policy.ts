import bcrypt from 'bcryptjs';

/** Machine-readable codes for guest upload policy (API + UI). */
export const UPLOAD_POLICY_ERROR_CODES = [
  'upload_disabled',
  'upload_expired',
  'upload_limit_reached',
  'upload_passcode_required',
  'upload_passcode_invalid',
] as const;

export type UploadPolicyErrorCode = (typeof UPLOAD_POLICY_ERROR_CODES)[number];

export type UploadPolicyResult =
  | { ok: true }
  | { ok: false; code: UploadPolicyErrorCode; message: string };

export const UPLOAD_POLICY_MESSAGES: Record<UploadPolicyErrorCode, string> = {
  upload_disabled: 'Uploads are disabled for this event.',
  upload_expired: 'The upload link has expired.',
  upload_limit_reached: 'This event has reached its upload limit.',
  upload_passcode_required: 'A passcode is required to upload.',
  upload_passcode_invalid: 'Invalid passcode.',
};

/** Inputs for server-side evaluation (include hash only on trusted paths). */
export interface UploadPolicyEvaluationInput {
  uploadLinksEnabled: boolean;
  uploadExpiresAt: string | null;
  uploadMaxFilesTotal: number | null;
  currentUploadCount: number;
  incomingFileCount: number;
  /** From public event payload or derived from hash presence. */
  uploadPasscodeRequired: boolean;
  /** Stored bcrypt hash; omit or null when not loaded (treated as misconfiguration if passcode required). */
  uploadPasscodeHash?: string | null;
  /** Raw passcode from multipart field or JSON (trimmed internally). */
  passcodePlain?: string | null;
  /** Override clock (tests). */
  now?: Date;
}

export function httpStatusForUploadPolicy(code: UploadPolicyErrorCode): 403 | 429 {
  return code === 'upload_limit_reached' ? 429 : 403;
}

export function isUploadPolicyFailure(
  r: UploadPolicyResult
): r is Extract<UploadPolicyResult, { ok: false }> {
  return !r.ok;
}

/**
 * Constant-time-friendly verify for supported hashes (bcrypt $2a/$2b).
 * Unknown hash formats return false.
 */
export async function verifyUploadPasscode(plain: string, hash: string): Promise<boolean> {
  const p = plain.trim();
  if (!p || !hash) return false;
  try {
    if (hash.startsWith('$2')) {
      return await bcrypt.compare(p, hash);
    }
    return false;
  } catch {
    return false;
  }
}

function fail(code: UploadPolicyErrorCode, message?: string): UploadPolicyResult {
  return { ok: false, code, message: message ?? UPLOAD_POLICY_MESSAGES[code] };
}

/**
 * Single source of truth for guest upload gating: disabled, expiry, cap, passcode.
 * Call after loading event and upload count, before accepting files.
 */
export async function evaluateUploadPolicy(
  input: UploadPolicyEvaluationInput
): Promise<UploadPolicyResult> {
  const now = input.now ?? new Date();
  const incoming = Math.max(0, Math.floor(Number(input.incomingFileCount)));
  const current = Math.max(0, Math.floor(Number(input.currentUploadCount)));

  if (!input.uploadLinksEnabled) {
    return fail('upload_disabled');
  }

  if (input.uploadExpiresAt) {
    const t = new Date(input.uploadExpiresAt).getTime();
    if (!Number.isFinite(t) || now.getTime() > t) {
      return fail('upload_expired');
    }
  }

  if (
    input.uploadMaxFilesTotal != null &&
    Number.isFinite(input.uploadMaxFilesTotal) &&
    input.uploadMaxFilesTotal >= 0
  ) {
    if (current + incoming > input.uploadMaxFilesTotal) {
      return fail('upload_limit_reached');
    }
  }

  if (!input.uploadPasscodeRequired) {
    return { ok: true };
  }

  const plain =
    typeof input.passcodePlain === 'string' ? input.passcodePlain.trim() : '';
  if (!plain) {
    return fail('upload_passcode_required');
  }

  const hash = input.uploadPasscodeHash;
  if (!hash?.length) {
    return fail('upload_passcode_invalid', UPLOAD_POLICY_MESSAGES.upload_passcode_invalid);
  }

  const matches = await verifyUploadPasscode(plain, hash);
  if (!matches) {
    return fail('upload_passcode_invalid');
  }

  return { ok: true };
}
