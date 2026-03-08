-- Add status to events for API consistency with app Event type.
alter table public.events
  add column if not exists status text not null default 'active'
  check (status in ('active', 'completed', 'draft'));

comment on column public.events.status is 'Event lifecycle: active, completed, or draft.';
