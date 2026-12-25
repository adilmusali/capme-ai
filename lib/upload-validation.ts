import crypto from 'crypto';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Checks whether a string is a valid UUID (used to validate route IDs safely). */
export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

/** Exact list of allowed media MIME types mapped to safe file extensions. */
export const ALLOWED_MEDIA_MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
} as const;

export type AllowedMediaMime = keyof typeof ALLOWED_MEDIA_MIME_TO_EXT;
export type AllowedMediaExt = (typeof ALLOWED_MEDIA_MIME_TO_EXT)[AllowedMediaMime];

const ALLOWED_MP4_BRANDS = new Set([
  'isom',
  'iso2',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'avc1',
  'M4V ',
  'dash',
  'msdh',
  'msix',
  'mp71',
]);

function normalizeMime(mime: string | null | undefined): string {
  if (!mime) return '';
  return mime.split(';')[0]?.trim().toLowerCase() ?? '';
}

export function isAllowedMediaMime(mime: string | null | undefined): mime is AllowedMediaMime {
  const normalized = normalizeMime(mime);
  return Object.prototype.hasOwnProperty.call(ALLOWED_MEDIA_MIME_TO_EXT, normalized);
}

function matchesBytes(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  if (bytes.length < offset + expected.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (bytes[offset + i] !== expected[i]) return false;
  }
  return true;
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  if (bytes.length < start + length) return '';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[start + i]);
  }
  return out;
}

/**
 * Inspects the opening bytes of a file to identify its real image or video format.
 * Returns null for unsupported or disguised files (such as SVG, HTML, or scripts).
 */
export function detectMediaMimeFromBytes(bytes: Uint8Array): AllowedMediaMime | null {
  if (bytes.length < 4) return null;

  // JPEG: FF D8 FF
  if (matchesBytes(bytes, 0, [0xff, 0xd8, 0xff])) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (matchesBytes(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png';
  }

  // GIF: GIF87a or GIF89a
  if (bytes.length >= 6) {
    const gifHeader = readAscii(bytes, 0, 6);
    if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
      return 'image/gif';
    }
  }

  // WebP: RIFF....WEBP
  if (bytes.length >= 12 && readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 4) === 'WEBP') {
    return 'image/webp';
  }

  // MP4: ....ftyp<brand>
  if (bytes.length >= 12 && readAscii(bytes, 4, 4) === 'ftyp') {
    const brand = readAscii(bytes, 8, 4);
    if (ALLOWED_MP4_BRANDS.has(brand)) {
      return 'video/mp4';
    }
  }

  // WebM: EBML header (1A 45 DF A3) followed by "webm" DocType in the opening header
  if (matchesBytes(bytes, 0, [0x1a, 0x45, 0xdf, 0xa3])) {
    const probeLen = Math.min(bytes.length, 64);
    const headerText = readAscii(bytes, 0, probeLen).toLowerCase();
    if (headerText.includes('webm')) {
      return 'video/webm';
    }
  }

  return null;
}

export type MediaValidationResult =
  | {
      ok: true;
      mimeType: AllowedMediaMime;
      ext: AllowedMediaExt;
      mediaType: 'image' | 'video';
    }
  | {
      ok: false;
      reason: string;
    };

/**
 * Validates an uploaded file's bytes and declared MIME type.
 * Always derives the file extension from the verified format rather than the user's filename.
 */
export function validateMediaFileBytes(
  bytes: Uint8Array,
  declaredMime?: string | null
): MediaValidationResult {
  if (!bytes || bytes.length === 0) {
    return { ok: false, reason: 'File is empty.' };
  }

  const normalizedDeclared = normalizeMime(declaredMime);
  if (normalizedDeclared && !isAllowedMediaMime(normalizedDeclared)) {
    return {
      ok: false,
      reason: 'Unsupported file type. Allowed formats: JPEG, PNG, GIF, WebP, MP4, and WebM.',
    };
  }

  const detectedMime = detectMediaMimeFromBytes(bytes);
  if (!detectedMime) {
    return {
      ok: false,
      reason: 'File contents do not match an allowed image or video format.',
    };
  }

  // Reject files whose real contents do not match the declared MIME type
  if (normalizedDeclared && normalizedDeclared !== detectedMime) {
    return {
      ok: false,
      reason: 'File contents do not match the declared file type.',
    };
  }

  const ext = ALLOWED_MEDIA_MIME_TO_EXT[detectedMime];
  const mediaType = detectedMime.startsWith('video/') ? 'video' : 'image';

  return {
    ok: true,
    mimeType: detectedMime,
    ext,
    mediaType,
  };
}

/**
 * Builds a safe storage object key using a validated event UUID, a fresh random ID,
 * and a verified extension (never trusting client filenames).
 */
export function buildSafeStoragePath(
  eventId: string,
  ext: AllowedMediaExt,
  uploadId?: string
): string {
  const cleanEventId = eventId.trim();
  if (!isValidUuid(cleanEventId)) {
    throw new Error('Invalid event ID for storage path');
  }
  const safeId = uploadId && isValidUuid(uploadId) ? uploadId.trim() : crypto.randomUUID();
  return `${cleanEventId}/${safeId}.${ext}`;
}
