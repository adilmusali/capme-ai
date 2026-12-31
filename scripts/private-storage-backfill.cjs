const sharp = require('sharp');

const EVENT_UPLOADS_BUCKET = 'event-uploads';
const EVENT_PREVIEWS_BUCKET = 'event-previews';
const BRANDING_ASSETS_BUCKET = 'branding-assets';

const DEFAULT_WATERMARK = {
  enabled: true,
  text: '© Capme.ai',
  opacity: 30,
};

function escapeXml(raw) {
  return String(raw || '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function extractLegacyBrandingPath(url) {
  if (!url || typeof url !== 'string') return null;
  try {
    const pathname = new URL(url).pathname;
    const marker = `/${EVENT_UPLOADS_BUCKET}/branding/`;
    const idx = pathname.indexOf(marker);
    if (idx < 0) return null;

    const relative = decodeURIComponent(pathname.slice(idx + marker.length)).trim();
    if (!relative || relative.startsWith('/') || relative.includes('..') || relative.includes('\\')) {
      return null;
    }

    return {
      sourcePath: `branding/${relative}`,
      targetPath: relative,
    };
  } catch {
    return null;
  }
}

function extractEventUploadPath(row) {
  const explicit = typeof row?.storage_path === 'string' ? row.storage_path.trim() : '';
  if (explicit && !explicit.startsWith('/') && !explicit.includes('..') && !explicit.includes('\\')) {
    return explicit;
  }
  const fileUrl = typeof row?.file_url === 'string' ? row.file_url : '';
  if (!fileUrl) return null;
  try {
    const pathname = new URL(fileUrl).pathname;
    const marker = `/${EVENT_UPLOADS_BUCKET}/`;
    const idx = pathname.indexOf(marker);
    if (idx < 0) return null;
    const rawPath = decodeURIComponent(pathname.slice(idx + marker.length)).trim();
    if (!rawPath || rawPath.startsWith('/') || rawPath.includes('..') || rawPath.includes('\\')) {
      return null;
    }
    return rawPath;
  } catch {
    return null;
  }
}

function guessImageContentType(path) {
  const lower = String(path || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function buildWatermarkSvg(width, height, text, opacityPercent) {
  const safeText = escapeXml(text) || escapeXml(DEFAULT_WATERMARK.text);
  const clampedOpacity = Math.min(90, Math.max(10, Math.round(opacityPercent || 30)));
  const alpha = Number((clampedOpacity / 100).toFixed(2));
  const strokeAlpha = Number(Math.min(0.85, alpha * 0.9).toFixed(2));
  const minSide = Math.max(120, Math.min(width, height));
  const fontSize = Math.max(18, Math.min(42, Math.round(minSide * 0.055)));
  const tileWidth = Math.max(220, Math.round(fontSize * Math.max(7, Math.min(14, safeText.length * 0.72))));
  const tileHeight = Math.max(130, Math.round(fontSize * 4.5));

  return Buffer.from(
    [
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
    ].join('\n'),
    'utf8'
  );
}

async function renderWatermarkedWebp(imageBytes, watermarkOptions) {
  const opts = {
    enabled:
      typeof watermarkOptions?.enabled === 'boolean'
        ? watermarkOptions.enabled
        : DEFAULT_WATERMARK.enabled,
    text: watermarkOptions?.text || DEFAULT_WATERMARK.text,
    opacity:
      typeof watermarkOptions?.opacity === 'number'
        ? watermarkOptions.opacity
        : DEFAULT_WATERMARK.opacity,
  };

  const resized = await sharp(imageBytes, { animated: false, limitInputPixels: 100_000_000 })
    .rotate()
    .resize({ width: 1000, height: 1000, fit: 'inside', withoutEnlargement: true })
    .toBuffer({ resolveWithObject: true });

  let pipeline = sharp(resized.data, { limitInputPixels: 100_000_000 });
  if (opts.enabled) {
    const svg = buildWatermarkSvg(resized.info.width, resized.info.height, opts.text, opts.opacity);
    pipeline = pipeline.composite([{ input: svg, top: 0, left: 0 }]);
  }

  const out = await pipeline.webp({ quality: 78, effort: 4 }).toBuffer();
  return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
}

async function resolveEventWatermark(supabase, eventId, cache) {
  if (cache.has(eventId)) return cache.get(eventId);
  let resolved = { ...DEFAULT_WATERMARK };
  try {
    const { data: ev } = await supabase
      .from('events')
      .select('organizer_id')
      .eq('id', eventId)
      .maybeSingle();
    if (ev?.organizer_id) {
      const { data: settings } = await supabase
        .from('user_settings')
        .select('watermark_enabled, watermark_text, watermark_opacity')
        .eq('user_id', ev.organizer_id)
        .maybeSingle();
      if (settings) {
        resolved = {
          enabled: settings.watermark_enabled,
          text: settings.watermark_text || DEFAULT_WATERMARK.text,
          opacity: settings.watermark_opacity ?? DEFAULT_WATERMARK.opacity,
        };
      }
    }
  } catch {
    // Fall back to defaults.
  }
  cache.set(eventId, resolved);
  return resolved;
}

/**
 * Migrates legacy brand logos from event-uploads/branding/* into branding-assets and
 * generates missing watermarked previews in event-previews before private bucket cutover.
 */
async function runPrivateStorageBackfill({ supabase, apply = false }) {
  const summary = {
    mode: apply ? 'apply' : 'dry-run',
    logosFound: 0,
    logosMigrated: 0,
    logosFailed: 0,
    previewsFound: 0,
    previewsGenerated: 0,
    previewsFailed: 0,
    errors: [],
    readyForCutover: false,
  };

  // 1. Find legacy organizer logos stored in event-uploads/branding/*
  const [{ data: settingsRows }, { data: profileRows }] = await Promise.all([
    supabase
      .from('user_settings')
      .select('user_id, logo_url')
      .like('logo_url', `%/event-uploads/branding/%`),
    supabase
      .from('profiles')
      .select('id, avatar_url')
      .like('avatar_url', `%/event-uploads/branding/%`),
  ]);

  const logoMap = new Map();
  for (const row of settingsRows ?? []) {
    const parsed = extractLegacyBrandingPath(row.logo_url);
    if (parsed) {
      logoMap.set(row.user_id, {
        userId: row.user_id,
        sourcePath: parsed.sourcePath,
        targetPath: parsed.targetPath,
        updateSettings: true,
        updateProfile: false,
      });
    }
  }
  for (const row of profileRows ?? []) {
    const parsed = extractLegacyBrandingPath(row.avatar_url);
    if (!parsed) continue;
    const existing = logoMap.get(row.id);
    if (existing) {
      existing.updateProfile = true;
    } else {
      logoMap.set(row.id, {
        userId: row.id,
        sourcePath: parsed.sourcePath,
        targetPath: parsed.targetPath,
        updateSettings: false,
        updateProfile: true,
      });
    }
  }

  summary.logosFound = logoMap.size;

  if (apply) {
    for (const item of logoMap.values()) {
      try {
        const { data: blob, error: dlErr } = await supabase.storage
          .from(EVENT_UPLOADS_BUCKET)
          .download(item.sourcePath);
        if (dlErr || !blob) {
          throw new Error(dlErr?.message || 'missing legacy logo object');
        }
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const { error: upErr } = await supabase.storage
          .from(BRANDING_ASSETS_BUCKET)
          .upload(item.targetPath, bytes, {
            contentType: guessImageContentType(item.targetPath),
            upsert: true,
          });
        if (upErr) throw new Error(upErr.message);

        const { data: pub } = supabase.storage
          .from(BRANDING_ASSETS_BUCKET)
          .getPublicUrl(item.targetPath);
        const newUrl = pub.publicUrl;

        if (item.updateSettings) {
          const { error } = await supabase
            .from('user_settings')
            .update({ logo_url: newUrl })
            .eq('user_id', item.userId);
          if (error) throw new Error(error.message);
        }
        if (item.updateProfile) {
          const { error } = await supabase
            .from('profiles')
            .update({ avatar_url: newUrl })
            .eq('id', item.userId);
          if (error) throw new Error(error.message);
        }

        await supabase.storage.from(EVENT_UPLOADS_BUCKET).remove([item.sourcePath]).catch(() => {});
        summary.logosMigrated += 1;
      } catch (err) {
        summary.logosFailed += 1;
        summary.errors.push(`logo:${item.userId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  // 2. Find legacy image uploads missing watermarked previews in event-previews
  const { data: pendingUploads, error: uploadsErr } = await supabase
    .from('uploads')
    .select('id, event_id, file_url, storage_path, preview_path, preview_status, file_size_bytes')
    .eq('file_type', 'image')
    .or('preview_path.is.null,preview_status.in.(pending,failed)');

  if (uploadsErr) {
    throw new Error(`Failed to query uploads for preview backfill: ${uploadsErr.message}`);
  }

  const uploadRows = pendingUploads ?? [];
  summary.previewsFound = uploadRows.length;

  if (apply) {
    const watermarkCache = new Map();
    for (const row of uploadRows) {
      try {
        const storagePath = extractEventUploadPath(row);
        if (!storagePath) {
          throw new Error('could not resolve event-uploads storage path');
        }

        const { data: blob, error: dlErr } = await supabase.storage
          .from(EVENT_UPLOADS_BUCKET)
          .download(storagePath);
        if (dlErr || !blob) {
          throw new Error(dlErr?.message || 'missing original image');
        }

        const originalBytes = new Uint8Array(await blob.arrayBuffer());
        const wm = await resolveEventWatermark(supabase, row.event_id, watermarkCache);
        const previewBytes = await renderWatermarkedWebp(originalBytes, wm);
        const previewPath = `${row.event_id}/${row.id}.webp`;

        const { error: upErr } = await supabase.storage
          .from(EVENT_PREVIEWS_BUCKET)
          .upload(previewPath, previewBytes, {
            contentType: 'image/webp',
            upsert: true,
          });
        if (upErr) throw new Error(upErr.message);

        const { error: dbErr } = await supabase
          .from('uploads')
          .update({
            storage_path: storagePath,
            preview_path: previewPath,
            preview_status: 'ready',
            file_size_bytes: row.file_size_bytes ?? originalBytes.byteLength,
          })
          .eq('id', row.id);
        if (dbErr) throw new Error(dbErr.message);

        summary.previewsGenerated += 1;
      } catch (err) {
        summary.previewsFailed += 1;
        summary.errors.push(`upload:${row.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  summary.readyForCutover = apply
    ? summary.logosFailed === 0 && summary.previewsFailed === 0
    : summary.logosFound === 0 && summary.previewsFound === 0;

  return summary;
}

function formatBackfillReport(summary) {
  const lines = [
    `Private Storage Backfill Report (${summary.mode})`,
    `  Legacy brand logos found: ${summary.logosFound} (migrated: ${summary.logosMigrated}, failed: ${summary.logosFailed})`,
    `  Image previews pending:   ${summary.previewsFound} (generated: ${summary.previewsGenerated}, failed: ${summary.previewsFailed})`,
    `  Ready for event-uploads lockdown: ${summary.readyForCutover ? 'YES' : 'NO'}`,
  ];
  if (summary.errors.length > 0) {
    lines.push('  Errors:');
    for (const err of summary.errors) {
      lines.push(`    - ${err}`);
    }
  }
  return lines.join('\n');
}

module.exports = {
  extractLegacyBrandingPath,
  extractEventUploadPath,
  runPrivateStorageBackfill,
  formatBackfillReport,
};
