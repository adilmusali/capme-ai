export function getUploadUrl(eventId: string): string {
  const path = `/upload/${encodeURIComponent(eventId)}`;
  if (typeof window !== 'undefined') {
    return `${window.location.origin}${path}`;
  }
  return path;
}

export function getFindPhotosUrl(eventId: string): string {
  const path = `/find-photos?event=${encodeURIComponent(eventId)}`;
  if (typeof window !== 'undefined') {
    return `${window.location.origin}${path}`;
  }
  return path;
}
