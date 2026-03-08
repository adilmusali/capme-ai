import type { Event } from '@/lib/types';

const STORAGE_KEY = 'organizer_created_events';

export function getCreatedEvents(): Event[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Event[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addCreatedEvent(event: Event): void {
  const existing = getCreatedEvents();
  const next = [event, ...existing.filter((e) => e.id !== event.id)];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}
