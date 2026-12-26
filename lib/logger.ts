/**
 * Structured JSON logger for server routes and backend helpers.
 * Emits single-line JSON entries, redacts sensitive keys, and stays quiet in tests by default.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

const SENSITIVE_KEY_PATTERN =
  /pass(word|code)|secret|token|authorization|cookie|api[-_]?key|email/i;

function isLogLevel(value: string | undefined): value is LogLevel {
  return value !== undefined && value in LEVEL_PRIORITY;
}

export function getActiveLogLevel(env: NodeJS.ProcessEnv = process.env): LogLevel {
  const configured = env.LOG_LEVEL?.trim().toLowerCase();
  if (isLogLevel(configured)) {
    return configured;
  }
  if (env.NODE_ENV === 'test') {
    return 'silent';
  }
  return 'info';
}

export function serializeError(err: unknown): { name: string; message: string } | string {
  if (err instanceof Error) {
    return {
      name: err.name,
      message: err.message,
    };
  }
  if (typeof err === 'string') {
    return err;
  }
  return 'Unknown error';
}

function sanitizeValue(key: string, value: unknown): unknown {
  if (SENSITIVE_KEY_PATTERN.test(key)) {
    return '[REDACTED]';
  }
  if (value instanceof Error) {
    return serializeError(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => (item instanceof Error ? serializeError(item) : item));
  }
  if (value && typeof value === 'object') {
    return sanitizeMeta(value as Record<string, unknown>);
  }
  return value;
}

export function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> {
  if (!meta) return {};
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (value !== undefined) {
      cleaned[key] = sanitizeValue(key, value);
    }
  }
  return cleaned;
}

function log(level: Exclude<LogLevel, 'silent'>, message: string, meta?: Record<string, unknown>) {
  const activeLevel = getActiveLogLevel();
  if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[activeLevel]) {
    return;
  }

  const payload = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...sanitizeMeta(meta),
  };
  const line = JSON.stringify(payload);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => log('debug', message, meta),
  info: (message: string, meta?: Record<string, unknown>) => log('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => log('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => log('error', message, meta),
};
