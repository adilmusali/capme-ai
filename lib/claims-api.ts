import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase, type Database } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import type { Claim } from '@/lib/types';

const CLAIM_STATUSES = ['pending', 'approved', 'rejected', 'paid', 'refunded'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

function toClaimStatus(s: string | null | undefined): Claim['status'] {
  return CLAIM_STATUSES.includes(s as ClaimStatus) ? (s as Claim['status']) : 'pending';
}

/** Fixed display amount used when the claims table does not store a per-claim amount. */
const DEFAULT_CLAIM_AMOUNT = 3.99;

type ClaimRow = Database['public']['Tables']['claims']['Row'];
type ClaimRowWithEvent = ClaimRow & { events?: { name: string } | null };

const CLAIM_SELECT =
  'id, event_id, selfie_url, matched_media_ids, payment_status, user_email, created_at, events(name)' as const;

function clampClaimsLimit(limit?: number): number {
  if (typeof limit === 'number' && Number.isFinite(limit)) {
    return Math.min(Math.max(Math.floor(limit), 1), 500);
  }
  return 200;
}

/** Maps a database claim row to the app Claim shape. */
export function mapRowToClaim(row: ClaimRowWithEvent, eventName?: string | null): Claim {
  const ids = row.matched_media_ids;
  const matchCount = Array.isArray(ids) ? ids.length : 0;
  const eventNameResolved = eventName ?? row.events?.name ?? '';
  return {
    id: row.id,
    eventId: row.event_id,
    eventName: eventNameResolved,
    userEmail: row.user_email ?? '',
    matchCount,
    amount: DEFAULT_CLAIM_AMOUNT,
    status: toClaimStatus(row.payment_status),
    createdAt: row.created_at ?? '',
    selfieUrl: row.selfie_url ?? '',
  };
}

export interface ClaimsFilters {
  eventId?: string | null;
  status?: string | null;
  limit?: number;
}

/**
 * Fetches claims for admins with optional event/status filters and a bounded row limit.
 */
export async function fetchClaims(
  filters: ClaimsFilters = {},
  client?: SupabaseClient<Database>
): Promise<Claim[]> {
  const db = client ?? supabase;
  let query = db
    .from('claims')
    .select(CLAIM_SELECT)
    .order('created_at', { ascending: false })
    .limit(clampClaimsLimit(filters.limit));

  if (filters.eventId) {
    query = query.eq('event_id', filters.eventId);
  }
  if (filters.status) {
    query = query.eq('payment_status', filters.status);
  }

  const { data, error } = await query;

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase fetchClaims error', { error: error.message });
    }
    return [];
  }

  return ((data ?? []) as unknown as ClaimRowWithEvent[]).map((row) => mapRowToClaim(row));
}

/**
 * Fetches claims for events owned by the given organizer.
 */
export async function fetchClaimsForOrganizer(
  organizerId: string,
  filters: ClaimsFilters = {},
  client?: SupabaseClient<Database>
): Promise<Claim[]> {
  const db = client ?? supabase;

  const { data: eventRows, error: eventsError } = await db
    .from('events')
    .select('id')
    .eq('organizer_id', organizerId);

  if (eventsError || !eventRows?.length) {
    return [];
  }

  const eventIds = eventRows.map((r) => r.id);

  if (filters.eventId && !eventIds.includes(filters.eventId)) {
    return [];
  }

  let query = db
    .from('claims')
    .select(CLAIM_SELECT)
    .in('event_id', eventIds)
    .order('created_at', { ascending: false })
    .limit(clampClaimsLimit(filters.limit));

  if (filters.eventId) {
    query = query.eq('event_id', filters.eventId);
  }
  if (filters.status) {
    query = query.eq('payment_status', filters.status);
  }

  const { data, error } = await query;

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase fetchClaimsForOrganizer error', { error: error.message });
    }
    return [];
  }

  return ((data ?? []) as unknown as ClaimRowWithEvent[]).map((row) => mapRowToClaim(row));
}

/**
 * Fetches a single claim by ID with its event name.
 */
export async function fetchClaimById(
  id: string,
  client?: SupabaseClient<Database>
): Promise<Claim | null> {
  const db = client ?? supabase;
  const { data, error } = await db
    .from('claims')
    .select(CLAIM_SELECT)
    .eq('id', id)
    .single();

  if (error || !data) return null;
  return mapRowToClaim(data as unknown as ClaimRowWithEvent);
}

/**
 * Updates a claim's payment_status column.
 */
export async function updateClaimStatus(
  id: string,
  status: Claim['status'],
  client?: SupabaseClient<Database>
): Promise<Claim | null> {
  const db = client ?? supabase;
  if (!CLAIM_STATUSES.includes(status)) return null;

  const { data, error } = await db
    .from('claims')
    .update({ payment_status: status })
    .eq('id', id)
    .select(CLAIM_SELECT)
    .single();

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase updateClaimStatus error', { error: error.message });
    }
    return null;
  }
  return data ? mapRowToClaim(data as unknown as ClaimRowWithEvent) : null;
}
