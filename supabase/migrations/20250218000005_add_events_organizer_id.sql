-- Tie events to the creating user so organizers see only their own.
alter table public.events
  add column if not exists organizer_id uuid references auth.users(id) on delete set null;

create index if not exists idx_events_organizer_id on public.events(organizer_id);

comment on column public.events.organizer_id is 'User who created the event; null for legacy or admin-created events.';

-- Replace insert/update policies so only the organizer is allowed to insert (with their id) and update/delete their rows.
drop policy if exists "Authenticated users can insert events" on public.events;
drop policy if exists "Authenticated users can update events" on public.events;

create policy "Users can insert own events"
  on public.events for insert
  to authenticated
  with check (organizer_id = auth.uid());

create policy "Organizers can update own events"
  on public.events for update
  to authenticated
  using (organizer_id = auth.uid())
  with check (organizer_id = auth.uid());

create policy "Organizers can delete own events"
  on public.events for delete
  to authenticated
  using (organizer_id = auth.uid());
