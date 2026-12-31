import { getEmailConfig, isEmailConfigured } from '@/lib/env';
import { logger } from '@/lib/logger';

const RESEND_EMAILS_ENDPOINT = 'https://api.resend.com/emails';

export interface ClaimDownloadEmailParams {
  claimId: string;
  to: string;
  eventName: string;
  matchCount: number;
  downloadUrl: string;
  expiresAt: string;
  amountFormatted?: string;
  env?: NodeJS.ProcessEnv;
}

export type SendEmailResult =
  | { sent: true; id: string | null }
  | { sent: false; reason: 'provider_unconfigured' };

/**
 * Escapes HTML special characters before interpolating untrusted strings into email markup.
 */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatExpiryForEmail(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Sends a transactional purchase receipt and portable ZIP download link via Resend's REST API.
 * Gracefully skips delivery when Resend credentials are not configured in local/test environments.
 */
export async function sendClaimDownloadEmail(
  params: ClaimDownloadEmailParams
): Promise<SendEmailResult> {
  const env = params.env ?? process.env;
  if (!isEmailConfigured(env)) {
    logger.warn('Transactional email provider not configured; skipping claim receipt email', {
      claimId: params.claimId,
    });
    return { sent: false, reason: 'provider_unconfigured' };
  }

  const config = getEmailConfig(env);
  const safeEventName = escapeHtml(params.eventName || 'Your Event');
  const safeDownloadUrl = escapeHtml(params.downloadUrl);
  const formattedExpiry = formatExpiryForEmail(params.expiresAt);
  const fileLabel = params.matchCount === 1 ? '1 file' : `${params.matchCount} files`;
  const subject = `Your photos from ${params.eventName || 'your event'} are ready to download`;

  const html = [
    '<div style="font-family: -apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, sans-serif; max-width: 560px; margin: 0 auto; color: #111827; line-height: 1.6;">',
    '  <h1 style="font-size: 22px; margin-bottom: 12px;">Your Capme AI photos are ready!</h1>',
    `  <p style="margin: 0 0 16px;">Thank you for your purchase${params.amountFormatted ? ` (${escapeHtml(params.amountFormatted)})` : ''}. Your full-resolution, watermark-free archive from <strong>${safeEventName}</strong> (${escapeHtml(fileLabel)}) is ready to download.</p>`,
    '  <p style="margin: 24px 0;">',
    `    <a href="${safeDownloadUrl}" style="display: inline-block; background: #7c3aed; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 24px; border-radius: 8px;">Download Full-Resolution ZIP</a>`,
    '  </p>',
    `  <p style="font-size: 13px; color: #4b5563; margin: 0 0 12px;">This private download link remains active until <strong>${escapeHtml(formattedExpiry)} (UTC)</strong>.</p>`,
    `  <p style="font-size: 12px; color: #6b7280; word-break: break-all;">If the button does not work, copy and paste this link into your browser:<br />${safeDownloadUrl}</p>`,
    '</div>',
  ].join('\n');

  const text = [
    'Your Capme AI photos are ready!',
    '',
    `Thank you for your purchase${params.amountFormatted ? ` (${params.amountFormatted})` : ''}.`,
    `Your full-resolution, watermark-free archive from ${params.eventName || 'your event'} (${fileLabel}) is ready to download:`,
    '',
    params.downloadUrl,
    '',
    `This private download link remains active until ${formattedExpiry} (UTC).`,
  ].join('\n');

  const payload: Record<string, unknown> = {
    from: config.from,
    to: [params.to.trim()],
    subject,
    html,
    text,
  };
  if (config.replyTo) {
    payload.reply_to = config.replyTo;
  }

  const response = await fetch(RESEND_EMAILS_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `claim-fulfillment:${params.claimId}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `Resend API request failed with status ${response.status}${errorText ? `: ${errorText.slice(0, 200)}` : ''}`
    );
  }

  const data = (await response.json().catch(() => ({}))) as { id?: string };
  return { sent: true, id: typeof data.id === 'string' ? data.id : null };
}
