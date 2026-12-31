#!/usr/bin/env node
/**
 * Migrates legacy brand logos out of event-uploads into branding-assets and generates
 * watermarked previews in event-previews for existing image uploads before cutover.
 *
 * Usage:
 *   node scripts/backfill-private-storage.mjs --dry-run
 *   node scripts/backfill-private-storage.mjs --apply
 */
import { createClient } from '@supabase/supabase-js';
import backfill from './private-storage-backfill.cjs';

const { runPrivateStorageBackfill, formatBackfillReport } = backfill;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const apply = process.argv.includes('--apply');
const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

try {
  const summary = await runPrivateStorageBackfill({ supabase, apply });
  console.log(formatBackfillReport(summary));
  process.exit(summary.readyForCutover ? 0 : 1);
} catch (error) {
  console.error('Backfill failed:', error instanceof Error ? error.message : String(error));
  process.exit(1);
}
