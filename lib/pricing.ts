export const COLLECTION_PRICE_CENTS = 399; // $3.99
export const PROCESSING_FEE_CENTS = 32; // $0.32
export const TOTAL_CHECKOUT_CENTS = COLLECTION_PRICE_CENTS + PROCESSING_FEE_CENTS;

export function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/**
 * Resolves exact photo and video counts so the breakdown always adds up to matchCount.
 */
export function resolveMediaCounts(
  matchCount: number,
  photoCount?: number | null,
  videoCount?: number | null
): { photoCount: number; videoCount: number } {
  const safeTotal = Math.max(0, Math.floor(Number.isFinite(matchCount) ? matchCount : 0));
  const hasExplicitPhotos =
    typeof photoCount === 'number' && Number.isInteger(photoCount) && photoCount >= 0;
  const hasExplicitVideos =
    typeof videoCount === 'number' && Number.isInteger(videoCount) && videoCount >= 0;

  if (hasExplicitPhotos && hasExplicitVideos && photoCount + videoCount === safeTotal) {
    return { photoCount, videoCount };
  }
  if (hasExplicitPhotos && photoCount <= safeTotal) {
    return { photoCount, videoCount: safeTotal - photoCount };
  }
  if (hasExplicitVideos && videoCount <= safeTotal) {
    return { photoCount: safeTotal - videoCount, videoCount };
  }
  return { photoCount: safeTotal, videoCount: 0 };
}
