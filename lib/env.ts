import { z } from 'zod';

const httpUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((val) => val.startsWith('http://') || val.startsWith('https://'), {
    message: 'Must be an http or https URL',
  });

const nonEmptyString = z.string().trim().min(1);

export const publicSupabaseEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: httpUrlSchema,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: nonEmptyString,
});

export const serviceRoleSupabaseEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: httpUrlSchema,
  SUPABASE_SERVICE_ROLE_KEY: nonEmptyString,
});

export const requiredServerEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: httpUrlSchema,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: nonEmptyString,
  SUPABASE_SERVICE_ROLE_KEY: nonEmptyString,
  STRIPE_SECRET_KEY: nonEmptyString,
});

const DEFAULT_REKOGNITION_COLLECTION_PREFIX = 'capme-event';
const DEFAULT_REKOGNITION_MATCH_THRESHOLD = 85;
const MIN_REKOGNITION_MATCH_THRESHOLD = 50;
const MAX_REKOGNITION_MATCH_THRESHOLD = 99;

const MIN_DOWNLOAD_TOKEN_SECRET_LENGTH = 32;
const DEV_FALLBACK_DOWNLOAD_TOKEN_SECRET = 'capme-dev-download-token-secret-do-not-use-in-prod';
const DEFAULT_DOWNLOAD_LINK_TTL_DAYS = 7;
const MIN_DOWNLOAD_LINK_TTL_DAYS = 1;
const MAX_DOWNLOAD_LINK_TTL_DAYS = 30;

const EMAIL_ADDRESS_REGEX = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const DISPLAY_EMAIL_REGEX = /^[^<>@]+<\s*[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+\s*>$/;

function isValidEmailSender(value: string): boolean {
  const trimmed = value.trim();
  return EMAIL_ADDRESS_REGEX.test(trimmed) || DISPLAY_EMAIL_REGEX.test(trimmed);
}

export const downloadTokenSecretSchema = z
  .string()
  .trim()
  .min(MIN_DOWNLOAD_TOKEN_SECRET_LENGTH, {
    message: `Must be at least ${MIN_DOWNLOAD_TOKEN_SECRET_LENGTH} characters`,
  });

export const emailEnvSchema = z.object({
  RESEND_API_KEY: nonEmptyString,
  EMAIL_FROM: nonEmptyString.refine(isValidEmailSender, {
    message: 'Must be a valid email address or "Name <email@domain>"',
  }),
  EMAIL_REPLY_TO: z
    .string()
    .trim()
    .refine((val) => EMAIL_ADDRESS_REGEX.test(val), {
      message: 'Must be a valid email address',
    })
    .optional(),
});

export interface EmailConfig {
  apiKey: string;
  from: string;
  replyTo?: string;
}

export const rekognitionEnvSchema = z.object({
  AWS_REKOGNITION_REGION: nonEmptyString,
  AWS_ACCESS_KEY_ID: nonEmptyString,
  AWS_SECRET_ACCESS_KEY: nonEmptyString,
  AWS_REKOGNITION_COLLECTION_PREFIX: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_.-]+$/, {
      message: 'Collection prefix may only contain letters, numbers, underscores, dots, and hyphens',
    })
    .optional(),
  AWS_REKOGNITION_MATCH_THRESHOLD: z.string().trim().optional(),
});

export interface RekognitionConfig {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  collectionPrefix: string;
  matchThreshold: number;
}

export interface EnvReadiness {
  ok: boolean;
  missing: string[];
  invalid: string[];
}

function formatEnvIssues(prefix: string, issues: z.ZodIssue[]): string {
  const fields = Array.from(new Set(issues.map((issue) => issue.path.join('.') || 'env')));
  return `${prefix}: invalid or missing ${fields.join(', ')}`;
}

/**
 * Validates and returns the public Supabase URL and anon key.
 */
export function getPublicSupabaseEnv(env: NodeJS.ProcessEnv = process.env): {
  url: string;
  anonKey: string;
} {
  const parsed = publicSupabaseEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });

  if (!parsed.success) {
    throw new Error(formatEnvIssues('Supabase public configuration error', parsed.error.issues));
  }

  return {
    url: parsed.data.NEXT_PUBLIC_SUPABASE_URL,
    anonKey: parsed.data.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}

/**
 * Validates and returns the Supabase URL and server-only service role key.
 */
export function getServiceRoleSupabaseEnv(env: NodeJS.ProcessEnv = process.env): {
  url: string;
  serviceRoleKey: string;
} {
  const parsed = serviceRoleSupabaseEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
  });

  if (!parsed.success) {
    throw new Error(
      formatEnvIssues('Supabase service role configuration error', parsed.error.issues)
    );
  }

  return {
    url: parsed.data.NEXT_PUBLIC_SUPABASE_URL,
    serviceRoleKey: parsed.data.SUPABASE_SERVICE_ROLE_KEY,
  };
}

/**
 * Checks required server environment variables without exposing any secret values.
 */
export function checkEnvReadiness(env: NodeJS.ProcessEnv = process.env): EnvReadiness {
  const keys: Array<keyof z.infer<typeof requiredServerEnvSchema>> = [
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'STRIPE_SECRET_KEY',
  ];

  const missing: string[] = [];
  const invalid: string[] = [];

  for (const key of keys) {
    const raw = env[key];
    if (!raw || raw.trim().length === 0) {
      missing.push(key);
    }
  }

  const parsed = requiredServerEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
    STRIPE_SECRET_KEY: env.STRIPE_SECRET_KEY,
  });

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? '');
      if (key && !missing.includes(key) && !invalid.includes(key)) {
        invalid.push(key);
      }
    }
  }

  return {
    ok: missing.length === 0 && invalid.length === 0,
    missing,
    invalid,
  };
}

/**
 * Checks whether the required AWS Rekognition credentials and region are present.
 */
export function isRekognitionConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.AWS_REKOGNITION_REGION?.trim() &&
      env.AWS_ACCESS_KEY_ID?.trim() &&
      env.AWS_SECRET_ACCESS_KEY?.trim()
  );
}

/**
 * Validates and returns AWS Rekognition configuration with safe defaults for
 * collection prefix and face match similarity threshold.
 */
export function getRekognitionConfig(env: NodeJS.ProcessEnv = process.env): RekognitionConfig {
  const rawPrefix = env.AWS_REKOGNITION_COLLECTION_PREFIX?.trim();
  const parsed = rekognitionEnvSchema.safeParse({
    AWS_REKOGNITION_REGION: env.AWS_REKOGNITION_REGION,
    AWS_ACCESS_KEY_ID: env.AWS_ACCESS_KEY_ID,
    AWS_SECRET_ACCESS_KEY: env.AWS_SECRET_ACCESS_KEY,
    AWS_REKOGNITION_COLLECTION_PREFIX: rawPrefix ? rawPrefix : undefined,
    AWS_REKOGNITION_MATCH_THRESHOLD: env.AWS_REKOGNITION_MATCH_THRESHOLD,
  });

  if (!parsed.success) {
    throw new Error(formatEnvIssues('AWS Rekognition configuration error', parsed.error.issues));
  }

  const rawThreshold = parsed.data.AWS_REKOGNITION_MATCH_THRESHOLD;
  const numericThreshold =
    rawThreshold && rawThreshold.length > 0 ? Number(rawThreshold) : Number.NaN;
  const matchThreshold = Number.isFinite(numericThreshold)
    ? Math.min(
        MAX_REKOGNITION_MATCH_THRESHOLD,
        Math.max(MIN_REKOGNITION_MATCH_THRESHOLD, numericThreshold)
      )
    : DEFAULT_REKOGNITION_MATCH_THRESHOLD;

  return {
    region: parsed.data.AWS_REKOGNITION_REGION,
    accessKeyId: parsed.data.AWS_ACCESS_KEY_ID,
    secretAccessKey: parsed.data.AWS_SECRET_ACCESS_KEY,
    collectionPrefix:
      parsed.data.AWS_REKOGNITION_COLLECTION_PREFIX ?? DEFAULT_REKOGNITION_COLLECTION_PREFIX,
    matchThreshold,
  };
}

/**
 * Returns the server secret used to sign portable paid-claim download tokens.
 * Enforces a minimum 32-character secret in production and falls back to a
 * deterministic development-only secret when unset outside production.
 */
export function getDownloadTokenSecret(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.DOWNLOAD_TOKEN_SECRET?.trim();
  const isProd = env.NODE_ENV === 'production';

  if (!raw) {
    if (isProd) {
      throw new Error(
        'Download token configuration error: missing DOWNLOAD_TOKEN_SECRET'
      );
    }
    return DEV_FALLBACK_DOWNLOAD_TOKEN_SECRET;
  }

  const parsed = downloadTokenSecretSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      'Download token configuration error: invalid DOWNLOAD_TOKEN_SECRET'
    );
  }

  return parsed.data;
}

/**
 * Returns the lifetime (in days) for portable paid-claim download links,
 * clamped safely between 1 and 30 days (defaults to 7).
 */
export function getDownloadLinkTtlDays(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.DOWNLOAD_LINK_TTL_DAYS?.trim();
  if (!raw) return DEFAULT_DOWNLOAD_LINK_TTL_DAYS;

  const numeric = Number(raw);
  if (!Number.isFinite(numeric)) return DEFAULT_DOWNLOAD_LINK_TTL_DAYS;

  return Math.min(
    MAX_DOWNLOAD_LINK_TTL_DAYS,
    Math.max(MIN_DOWNLOAD_LINK_TTL_DAYS, Math.floor(numeric))
  );
}

/**
 * Checks whether transactional email credentials (Resend) are configured.
 */
export function isEmailConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.RESEND_API_KEY?.trim() && env.EMAIL_FROM?.trim());
}

/**
 * Validates and returns transactional email provider configuration.
 */
export function getEmailConfig(env: NodeJS.ProcessEnv = process.env): EmailConfig {
  const rawReplyTo = env.EMAIL_REPLY_TO?.trim();
  const parsed = emailEnvSchema.safeParse({
    RESEND_API_KEY: env.RESEND_API_KEY,
    EMAIL_FROM: env.EMAIL_FROM,
    EMAIL_REPLY_TO: rawReplyTo ? rawReplyTo : undefined,
  });

  if (!parsed.success) {
    throw new Error(formatEnvIssues('Transactional email configuration error', parsed.error.issues));
  }

  return {
    apiKey: parsed.data.RESEND_API_KEY,
    from: parsed.data.EMAIL_FROM,
    ...(parsed.data.EMAIL_REPLY_TO ? { replyTo: parsed.data.EMAIL_REPLY_TO } : {}),
  };
}
