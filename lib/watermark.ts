import type { SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { DEFAULT_USER_SETTINGS } from '@/lib/settings-types';
import type { Database } from '@/lib/supabase';
import { isValidUuid, type AllowedMediaMime } from '@/lib/upload-validation';

export const PREVIEW_MAX_DIMENSION = 1000;
export const PREVIEW_WEBP_QUALITY = 78;
export const PREVIEW_LIMIT_INPUT_PIXELS = 100_000_000;

const MIN_WATERMARK_OPACITY = 10;
const MAX_WATERMARK_OPACITY = 90;
const MAX_WATERMARK_TEXT_LENGTH = 120;

const SUPPORTED_IMAGE_MIMES = new Set<AllowedMediaMime>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export interface WatermarkOptions {
  enabled: boolean;
  text: string;
  opacity: number;
}

export interface GeneratedPreview {
  bytes: Uint8Array;
  mimeType: 'image/webp';
  ext: 'webp';
  width: number;
  height: number;
}

/**
 * Strips unsafe control characters and XML-escapes text before embedding it inside an SVG overlay.
 */
export function escapeXmlText(raw: string): string {
  const cleaned = raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Normalizes organizer watermark preferences with safe bounds and defaults.
 */
export function normalizeWatermarkOptions(options?: Partial<WatermarkOptions>): WatermarkOptions {
  const enabled =
    typeof options?.enabled === 'boolean'
      ? options.enabled
      : DEFAULT_USER_SETTINGS.watermarkEnabled;

  const rawText = typeof options?.text === 'string' ? options.text.trim() : '';
  const text = (rawText || DEFAULT_USER_SETTINGS.watermarkText).slice(0, MAX_WATERMARK_TEXT_LENGTH);

  const rawOpacity =
    typeof options?.opacity === 'number' && Number.isFinite(options.opacity)
      ? Math.round(options.opacity)
      : DEFAULT_USER_SETTINGS.watermarkOpacity;
  const opacity = Math.min(MAX_WATERMARK_OPACITY, Math.max(MIN_WATERMARK_OPACITY, rawOpacity));

  return { enabled, text, opacity };
}

/**
 * Builds a safe object key inside the private event-previews bucket for a given upload.
 */
export function buildSafePreviewStoragePath(eventId: string, uploadId: string): string {
  const cleanEventId = eventId?.trim();
  const cleanUploadId = uploadId?.trim();
  if (!isValidUuid(cleanEventId)) {
    throw new Error('Invalid event ID for preview storage path');
  }
  if (!isValidUuid(cleanUploadId)) {
    throw new Error('Invalid upload ID for preview storage path');
  }
  return `${cleanEventId}/${cleanUploadId}.webp`;
}

/**
 * Builds a tiled diagonal SVG watermark overlay sized to the target preview dimensions.
 * Uses both a dark outline and white fill so the watermark remains legible on bright and dark photos.
 */
function buildWatermarkSvg(width: number, height: number, text: string, opacityPercent: number): Buffer {
  const safeText = escapeXmlText(text) || escapeXmlText(DEFAULT_USER_SETTINGS.watermarkText);
  const alpha = Number((opacityPercent / 100).toFixed(2));
  const strokeAlpha = Number(Math.min(0.85, alpha * 0.9).toFixed(2));
  const minSide = Math.max(120, Math.min(width, height));
  const fontSize = Math.max(18, Math.min(42, Math.round(minSide * 0.055)));
  const tileWidth = Math.max(220, Math.round(fontSize * Math.max(7, Math.min(14, safeText.length * 0.72))));
  const tileHeight = Math.max(130, Math.round(fontSize * 4.5));

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    '  <defs>',
    `    <pattern id="wm-tile" width="${tileWidth}" height="${tileHeight}" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">`,
    `      <text x="${Math.round(tileWidth / 2)}" y="${Math.round(tileHeight / 2)}"`,
    '        text-anchor="middle" dominant-baseline="middle"',
    `        font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-weight="700" font-size="${fontSize}"`,
    `        fill="rgba(255,255,255,${alpha})" stroke="rgba(0,0,0,${strokeAlpha})" stroke-width="${Math.max(1, Math.round(fontSize * 0.06))}"`,
    '        paint-order="stroke fill">',
    `        ${safeText}`,
    '      </text>',
    '    </pattern>',
    '  </defs>',
    `  <rect width="${width}" height="${height}" fill="url(#wm-tile)" />`,
    '</svg>',
  ].join('\n');

  return Buffer.from(svg, 'utf8');
}

/**
 * Generates a resized, EXIF-stripped WebP preview image (and applies a tiled diagonal
 * watermark when enabled) suitable for storing in the private event-previews bucket.
 */
export async function generateWatermarkedPreview(
  imageBytes: Uint8Array,
  mimeType: AllowedMediaMime,
  options?: Partial<WatermarkOptions>
): Promise<GeneratedPreview> {
  if (!SUPPORTED_IMAGE_MIMES.has(mimeType)) {
    throw new Error(`Unsupported media type for preview generation: ${mimeType}`);
  }
  if (!imageBytes || imageBytes.byteLength === 0) {
    throw new Error('Image buffer is empty');
  }

  const normalized = normalizeWatermarkOptions(options);

  const resized = await sharp(imageBytes, {
    animated: false,
    limitInputPixels: PREVIEW_LIMIT_INPUT_PIXELS,
  })
    .rotate()
    .resize({
      width: PREVIEW_MAX_DIMENSION,
      height: PREVIEW_MAX_DIMENSION,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .toBuffer({ resolveWithObject: true });

  const width = resized.info.width;
  const height = resized.info.height;

  let pipeline = sharp(resized.data, { limitInputPixels: PREVIEW_LIMIT_INPUT_PIXELS });
  if (normalized.enabled) {
    const svgOverlay = buildWatermarkSvg(width, height, normalized.text, normalized.opacity);
    pipeline = pipeline.composite([{ input: svgOverlay, top: 0, left: 0 }]);
  }

  const output = await pipeline
    .webp({ quality: PREVIEW_WEBP_QUALITY, effort: 4 })
    .toBuffer();

  return {
    bytes: new Uint8Array(output.buffer, output.byteOffset, output.byteLength),
    mimeType: 'image/webp',
    ext: 'webp',
    width,
    height,
  };
}

/**
 * Loads the effective watermark preferences for an event from its organizer's user_settings,
 * falling back to safe platform defaults if no organizer or settings row exists.
 */
export async function resolveEventWatermarkOptions(
  eventId: string,
  serviceClient: SupabaseClient<Database>
): Promise<WatermarkOptions> {
  const defaults = normalizeWatermarkOptions();
  if (!isValidUuid(eventId)) {
    return defaults;
  }

  try {
    const { data: eventRow, error: eventError } = await serviceClient
      .from('events')
      .select('organizer_id')
      .eq('id', eventId)
      .maybeSingle();

    if (eventError || !eventRow?.organizer_id) {
      return defaults;
    }

    const { data: settingsRow, error: settingsError } = await serviceClient
      .from('user_settings')
      .select('watermark_enabled, watermark_text, watermark_opacity')
      .eq('user_id', eventRow.organizer_id)
      .maybeSingle();

    if (settingsError || !settingsRow) {
      return defaults;
    }

    return normalizeWatermarkOptions({
      enabled: settingsRow.watermark_enabled,
      text: settingsRow.watermark_text,
      opacity: settingsRow.watermark_opacity,
    });
  } catch {
    return defaults;
  }
}
