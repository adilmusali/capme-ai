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
