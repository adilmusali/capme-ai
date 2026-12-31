-- Backfill storage_path from legacy event-uploads URLs and mark existing
-- video uploads as skipped for watermarked image preview generation.

with extracted as (
  select
    id,
    btrim(
      split_part(
        split_part(
          split_part(file_url, '/event-uploads/', 2),
          '?',
          1
        ),
        '#',
        1
      )
    ) as candidate_path
  from public.uploads
  where storage_path is null
    and file_url like '%/event-uploads/%'
)
update public.uploads u
set storage_path = e.candidate_path
from extracted e
where u.id = e.id
  and e.candidate_path <> ''
  and left(e.candidate_path, 1) <> '/'
  and position('..' in e.candidate_path) = 0
  and position(E'\\' in e.candidate_path) = 0
  and position('//' in e.candidate_path) = 0;

-- Videos do not generate watermarked still previews via sharp.
update public.uploads
set preview_status = 'skipped'
where preview_status = 'pending'
  and lower(coalesce(file_type, '')) like 'video%';
