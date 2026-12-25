import {
  buildSafeStoragePath,
  detectMediaMimeFromBytes,
  isAllowedMediaMime,
  isValidUuid,
  validateMediaFileBytes,
} from '@/lib/upload-validation';

const VALID_EVENT_ID = '550e8400-e29b-41d4-a716-446655440000';

describe('upload-validation', () => {
  describe('isValidUuid', () => {
    it('accepts valid UUIDs and rejects malformed strings or path traversal', () => {
      expect(isValidUuid(VALID_EVENT_ID)).toBe(true);
      expect(isValidUuid('../etc/passwd')).toBe(false);
      expect(isValidUuid('not-a-uuid')).toBe(false);
      expect(isValidUuid('')).toBe(false);
      expect(isValidUuid(null)).toBe(false);
    });
  });

  describe('isAllowedMediaMime', () => {
    it('allows exact supported image and video MIME types only', () => {
      expect(isAllowedMediaMime('image/jpeg')).toBe(true);
      expect(isAllowedMediaMime('image/png')).toBe(true);
      expect(isAllowedMediaMime('image/webp')).toBe(true);
      expect(isAllowedMediaMime('video/mp4')).toBe(true);
      expect(isAllowedMediaMime('video/webm; codecs=vp9')).toBe(true);
    });

    it('rejects SVG, HTML, and arbitrary types', () => {
      expect(isAllowedMediaMime('image/svg+xml')).toBe(false);
      expect(isAllowedMediaMime('text/html')).toBe(false);
      expect(isAllowedMediaMime('application/octet-stream')).toBe(false);
    });
  });

  describe('validateMediaFileBytes', () => {
    it('validates real JPEG, PNG, GIF, WebP, MP4, and WebM headers', () => {
      const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
      const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
      const gif = Buffer.from('GIF89a\x01\x00\x01\x00');
      const webp = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ');
      const mp4 = Buffer.from('\x00\x00\x00\x18ftypisom\x00\x00\x02\x00');
      const webm = Buffer.concat([
        Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84]),
        Buffer.from('webm'),
      ]);

      expect(validateMediaFileBytes(jpeg, 'image/jpeg')).toEqual({
        ok: true,
        mimeType: 'image/jpeg',
        ext: 'jpg',
        mediaType: 'image',
      });
      expect(validateMediaFileBytes(png, 'image/png')).toEqual({
        ok: true,
        mimeType: 'image/png',
        ext: 'png',
        mediaType: 'image',
      });
      expect(validateMediaFileBytes(gif, 'image/gif')).toEqual({
        ok: true,
        mimeType: 'image/gif',
        ext: 'gif',
        mediaType: 'image',
      });
      expect(validateMediaFileBytes(webp, 'image/webp')).toEqual({
        ok: true,
        mimeType: 'image/webp',
        ext: 'webp',
        mediaType: 'image',
      });
      expect(validateMediaFileBytes(mp4, 'video/mp4')).toEqual({
        ok: true,
        mimeType: 'video/mp4',
        ext: 'mp4',
        mediaType: 'video',
      });
      expect(validateMediaFileBytes(webm, 'video/webm')).toEqual({
        ok: true,
        mimeType: 'video/webm',
        ext: 'webm',
        mediaType: 'video',
      });
    });

    it('rejects SVG disguised as image/jpeg', () => {
      const svgBytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
      expect(detectMediaMimeFromBytes(svgBytes)).toBeNull();
      const res = validateMediaFileBytes(svgBytes, 'image/jpeg');
      expect(res.ok).toBe(false);
    });

    it('rejects declared MIME mismatch (PNG bytes declared as image/jpeg)', () => {
      const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const res = validateMediaFileBytes(png, 'image/jpeg');
      expect(res.ok).toBe(false);
    });
  });

  describe('buildSafeStoragePath', () => {
    it('builds a clean eventId/uuid.ext key and rejects invalid event IDs', () => {
      const path = buildSafeStoragePath(VALID_EVENT_ID, 'jpg');
      expect(path).toMatch(
        /^550e8400-e29b-41d4-a716-446655440000\/[0-9a-f-]{36}\.jpg$/i
      );
      expect(() => buildSafeStoragePath('../escape', 'jpg')).toThrow();
    });
  });
});
