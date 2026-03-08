import { NextResponse } from 'next/server';

/** Consistent JSON error response for events API */
export function jsonError(message: string, status: number): NextResponse {
  return NextResponse.json({ error: message }, { status });
}
