import type { SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import type { Database } from '@/lib/supabase';
import {
  buildSafePreviewStoragePath,
  escapeXmlText,
  generateWatermarkedPreview,
  normalizeWatermarkOptions,
  PREVIEW_MAX_DIMENSION,
  resolveEventWatermarkOptions,
} from '@/lib/watermark';

const EVENT_ID = '11111111-1111-4111-8111-111111111111';
const UPLOAD_ID = '22222222-2222-4222-8222-222222222222';
const ORGANIZER_ID = '33333333-3333-4333-8333-333333333333';

async function createSampleJpeg(width: number, height: number): Promise<Uint8Array> {
  const buf = await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 40, g: 120, b: 200 },
    },
  })
    .withExif({
      IFD0: {
        Make: 'CapmeTestCam',
        Model: 'TestModel',
      },
    })
    .jpeg({ quality: 90 })
    .toBuffer();

  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

describe('watermark preview generator', () => {
  it('escapes XML/SVG special characters and strips control characters', () => {
    expect(escapeXmlText('  <script>"Capme & \'Test\'"\x00</script>  ')).toBe(
      '&lt;script&gt;&quot;Capme &amp; &apos;Test&apos;&quot;&lt;/script&gt;'
    );
  });

  it('normalizes watermark options with safe bounds and defaults', () => {
    expect(normalizeWatermarkOptions()).toEqual({
      enabled: true,
      text: '© Capme.ai',
      opacity: 30,
    });

    expect(
      normalizeWatermarkOptions({
        enabled: true,
        text: '   ',
        opacity: 150,
      })
    ).toEqual({
      enabled: true,
      text: '© Capme.ai',
      opacity: 90,
    });

    expect(
      normalizeWatermarkOptions({
        enabled: false,
        text: 'Studio Alpha',
        opacity: 2,
      })
    ).toEqual({
      enabled: false,
      text: 'Studio Alpha',
      opacity: 10,
    });
  });

  it('builds safe preview storage paths and rejects invalid UUIDs', () => {
    expect(buildSafePreviewStoragePath(EVENT_ID, UPLOAD_ID)).toBe(`${EVENT_ID}/${UPLOAD_ID}.webp`);
    expect(() => buildSafePreviewStoragePath('not-a-uuid', UPLOAD_ID)).toThrow(/event ID/i);
    expect(() => buildSafePreviewStoragePath(EVENT_ID, 'not-a-uuid')).toThrow(/upload ID/i);
  });

  it('resizes oversized JPEGs to <= 1000px WebP, strips EXIF, and renders watermark differences', async () => {
    const largeJpeg = await createSampleJpeg(2400, 1600);

    const watermarked = await generateWatermarkedPreview(largeJpeg, 'image/jpeg', {
      enabled: true,
      text: '© Studio <Test> & "Co"',
      opacity: 60,
    });
    const clean = await generateWatermarkedPreview(largeJpeg, 'image/jpeg', {
      enabled: false,
      text: '© Studio',
      opacity: 60,
    });

    expect(watermarked.mimeType).toBe('image/webp');
    expect(watermarked.ext).toBe('webp');
    expect(watermarked.width).toBeLessThanOrEqual(PREVIEW_MAX_DIMENSION);
    expect(watermarked.height).toBeLessThanOrEqual(PREVIEW_MAX_DIMENSION);
    expect(watermarked.width).toBe(1000);
    expect(watermarked.height).toBe(667);

    // Confirm EXIF metadata was stripped from the output WebP.
    const meta = await sharp(watermarked.bytes).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();

    // Confirm watermarking actually alters rendered pixels compared to an unwatermarked preview.
    expect(Buffer.compare(Buffer.from(watermarked.bytes), Buffer.from(clean.bytes))).not.toBe(0);
  });

  it('rejects non-image MIME types and empty buffers', async () => {
    await expect(
      generateWatermarkedPreview(new Uint8Array([0x00, 0x01]), 'video/mp4')
    ).rejects.toThrow(/Unsupported media type/i);

    await expect(
      generateWatermarkedPreview(new Uint8Array(), 'image/jpeg')
    ).rejects.toThrow(/empty/i);
  });

  it('resolves organizer watermark settings and falls back safely to defaults', async () => {
    const customClient = {
      from: jest.fn((table: string) => {
        if (table === 'events') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { organizer_id: ORGANIZER_ID },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: {
                  watermark_enabled: true,
                  watermark_text: '© Gala Photos',
                  watermark_opacity: 45,
                },
                error: null,
              }),
            }),
          }),
        };
      }),
    } as unknown as SupabaseClient<Database>;

    expect(await resolveEventWatermarkOptions(EVENT_ID, customClient)).toEqual({
      enabled: true,
      text: '© Gala Photos',
      opacity: 45,
    });

    const missingOrganizerClient = {
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: { organizer_id: null }, error: null }),
          }),
        }),
      }),
    } as unknown as SupabaseClient<Database>;

    expect(await resolveEventWatermarkOptions(EVENT_ID, missingOrganizerClient)).toEqual({
      enabled: true,
      text: '© Capme.ai',
      opacity: 30,
    });

    expect(await resolveEventWatermarkOptions('bad-uuid', customClient)).toEqual({
      enabled: true,
      text: '© Capme.ai',
      opacity: 30,
    });
  });
});
