/** Supabase Storage bucket storing private original event photos and videos. */
export const EVENT_UPLOADS_BUCKET = 'event-uploads' as const;

/** Supabase Storage bucket storing private watermarked, low-resolution guest previews. */
export const EVENT_PREVIEWS_BUCKET = 'event-previews' as const;

/** Supabase Storage bucket storing public organizer brand logos and avatars. */
export const BRANDING_ASSETS_BUCKET = 'branding-assets' as const;

/** Supabase Storage bucket storing private cached ZIP archives for paid photo claims. */
export const CLAIM_ARCHIVES_BUCKET = 'claim-archives' as const;

export type StorageBucketId =
  | typeof EVENT_UPLOADS_BUCKET
  | typeof EVENT_PREVIEWS_BUCKET
  | typeof BRANDING_ASSETS_BUCKET
  | typeof CLAIM_ARCHIVES_BUCKET;

/** Signed URL lifetime (seconds) for authenticated organizer and admin media views. */
export const ORIGINAL_MEDIA_SIGNED_URL_TTL_SECONDS = 3600;

/** Signed URL lifetime (seconds) for authenticated organizer and admin original downloads. */
export const ORIGINAL_DOWNLOAD_SIGNED_URL_TTL_SECONDS = 120;

/** Signed URL lifetime (seconds) for watermarked guest search previews. */
export const WATERMARKED_PREVIEW_SIGNED_URL_TTL_SECONDS = 1800;

/** Signed URL lifetime (seconds) for verified paid claim ZIP archive downloads. */
export const CLAIM_ARCHIVE_SIGNED_URL_TTL_SECONDS = 300;
