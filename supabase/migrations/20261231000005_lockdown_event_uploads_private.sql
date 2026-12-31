-- Lock down event-uploads as a private bucket and remove public read access so
-- original event photos and videos require server-side authorization or verified
-- claim payment. Apply only after deploying signed-URL application code and
-- verifying scripts/backfill-private-storage.mjs reports zero unmigrated assets.

update storage.buckets
set public = false
where id = 'event-uploads';

drop policy if exists "Public read for event-uploads bucket" on storage.objects;
