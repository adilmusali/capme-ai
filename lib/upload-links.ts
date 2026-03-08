export function getUploadUrl(eventId: string): string {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/upload/${eventId}`;
  }
  return `/upload/${eventId}`;
}

