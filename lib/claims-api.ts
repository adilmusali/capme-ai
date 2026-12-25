import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Claim } from '@/lib/types';
import type { Database } from '@/lib/supabase';

const CLAIM_STATUSES = ['pending', 'approved', 'rejected', 'paid', 'refunded'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

function toClaimStatus(s: string | null | undefined): Claim['status'] {
  return CLAIM_STATUSES.includes(s as ClaimStatus) ? (s as Claim['status']) : 'pending';
}

/** Fixed amount for display when DB has no amount column */
const DEFAULT_CLAIM_AMOUNT = 3.99;

type ClaimRow = Database['public']['Tables']['claims']['Row'];

/** Row with optional joined event name (from select with events relation) */
type ClaimRowWithEvent = ClaimRow & { events?: { name: string } | null };

/**
 * Map Supabase claims row to app Claim type.
 * eventName can be passed when not joining events table.
 */
export function mapRowToClaim(row: ClaimRowWithEvent, eventName?: string | null): Claim {
  const ids = row.matched_media_ids;
  const matchCount = Array.isArray(ids) ? ids.length : 0;
  const eventNameResolved = eventName ?? (row as ClaimRowWithEvent).events?.name ?? '';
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
}

/**
 * Fetch all claims (for admin). Optional filters by eventId and status.
 * Joins events to get event name. Order by created_at desc.
 */
export async function fetchClaims(
  filters: ClaimsFilters = {},
  client?: SupabaseClient<Database>
): Promise<Claim[]> {
  const db = client ?? supabase;
  let query = (db as any)
    .from('claims')
    .select('id, event_id, selfie_url, matched_media_ids, payment_status, user_email, created_at, events(name)')
    .order('created_at', { ascending: false });

  if (filters.eventId) {
    query = query.eq('event_id', filters.eventId);
  }
  if (filters.status) {
    query = query.eq('payment_status', filters.status);
  }

  const { data, error } = await query;

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase fetchClaims error:', error.message);
    }
    return [];
  }

  return (data ?? []).map((row: ClaimRowWithEvent) => mapRowToClaim(row));
}

/**
 * Fetch claims for events owned by the given organizer.
 * Optional filters by eventId and status.
 */
export async function fetchClaimsForOrganizer(
  organizerId: string,
  filters: ClaimsFilters = {},
  client?: SupabaseClient<Database>
): Promise<Claim[]> {
  const db = client ?? supabase;

  const { data: eventRows, error: eventsError } = await (db as any)
    .from('events')
    .select('id')
    .eq('organizer_id', organizerId);

  if (eventsError || !eventRows?.length) {
    return [];
  }

  const eventIds = eventRows.map((r: { id: string }) => r.id);

  let query = (db as any)
    .from('claims')
    .select('id, event_id, selfie_url, matched_media_ids, payment_status, user_email, created_at, events(name)')
    .in('event_id', eventIds)
    .order('created_at', { ascending: false });

  if (filters.eventId) {
    if (!eventIds.includes(filters.eventId)) return [];
    query = query.eq('event_id', filters.eventId);
  }
  if (filters.status) {
    query = query.eq('payment_status', filters.status);
  }

  const { data, error } = await query;

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase fetchClaimsForOrganizer error:', error.message);
    }
    return [];
  }

  return (data ?? []).map((row: ClaimRowWithEvent) => mapRowToClaim(row));
}

/**
 * Fetch a single claim by id with event name.
 */
export async function fetchClaimById(
  id: string,
  client?: SupabaseClient<Database>
): Promise<Claim | null> {
  const db = client ?? supabase;
  const { data, error } = await (db as any)
    .from('claims')
    .select('id, event_id, selfie_url, matched_media_ids, payment_status, user_email, created_at, events(name)')
    .eq('id', id)
    .single();

  if (error || !data) return null;
  return mapRowToClaim(data as ClaimRowWithEvent);
}

/**
 * Update a claim's payment_status. Allowed values: pending, approved, rejected, paid.
 */
export async function updateClaimStatus(
  id: string,
  status: Claim['status'],
  client?: SupabaseClient<Database>
): Promise<Claim | null> {
  const db = client ?? supabase;
  if (!CLAIM_STATUSES.includes(status)) return null;

  const { data, error } = await (db as any)
    .from('claims')
    .update({ payment_status: status })
    .eq('id', id)
    .select('id, event_id, selfie_url, matched_media_ids, payment_status, user_email, created_at, events(name)')
    .single();

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase updateClaimStatus error:', error.message);
    }
    return null;
  }
  return data ? mapRowToClaim(data as ClaimRowWithEvent) : null;
}
