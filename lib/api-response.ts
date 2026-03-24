import { NextResponse } from 'next/server';
import type { UploadPolicyErrorCode } from '@/lib/upload-policy-codes';
import type { UploadPolicyResult } from '@/lib/upload-policy';
import { httpStatusForUploadPolicy, isUploadPolicyFailure } from '@/lib/upload-policy';

/** Consistent JSON error response for events API */
export function jsonError(message: string, status: number): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

/** Structured upload-policy error: `code` for clients; 429 only for limit reached, else 403. */
export function jsonUploadPolicyError(
  code: UploadPolicyErrorCode,
  message: string
): NextResponse {
  const status = httpStatusForUploadPolicy(code);
  return NextResponse.json({ error: message, code }, { status });
}

/** If policy failed, returns the JSON response; otherwise null. */
export function jsonFromUploadPolicyResult(result: UploadPolicyResult): NextResponse | null {
  if (!isUploadPolicyFailure(result)) return null;
  return jsonUploadPolicyError(result.code, result.message);
}
