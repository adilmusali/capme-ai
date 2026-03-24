/** Shared with API + guest UI (no server-only deps). Keep in sync with upload policy evaluation. */
export const UPLOAD_POLICY_ERROR_CODES = [
  'upload_disabled',
  'upload_expired',
  'upload_limit_reached',
  'upload_passcode_required',
  'upload_passcode_invalid',
] as const;

export type UploadPolicyErrorCode = (typeof UPLOAD_POLICY_ERROR_CODES)[number];

export function isUploadPolicyErrorCode(value: unknown): value is UploadPolicyErrorCode {
  return (
    typeof value === 'string' &&
    (UPLOAD_POLICY_ERROR_CODES as readonly string[]).includes(value)
  );
}
