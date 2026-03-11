-- Ensure events_with_aggregates runs with invoker privileges.
-- This makes RLS/permissions evaluate as the querying user (not the view owner).
alter view public.events_with_aggregates set (security_invoker = true);

